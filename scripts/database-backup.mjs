import { spawn } from "node:child_process";
import {
    access,
    mkdir,
    mkdtemp,
    rm,
    stat,
    unlink,
    writeFile,
} from "node:fs/promises";
import { createInterface } from "node:readline";
import { stdin, stdout } from "node:process";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";

const usage = `Usage:
  node scripts/database-backup.mjs backup [archive.dump]
  node scripts/database-backup.mjs restore <archive.dump>

Backups include the public schema only. Restore replaces public-schema objects
in the target database and requires interactive confirmation.
Set DATABASE_URL in the environment before running either command.`;

function getConnection() {
    const rawUrl = process.env.DATABASE_URL;
    if (!rawUrl) {
        throw new Error("Set DATABASE_URL in the environment before running this command.");
    }

    let url;
    try {
        url = new URL(rawUrl);
    } catch {
        throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
    }

    if (!["postgres:", "postgresql:"].includes(url.protocol)) {
        throw new Error("DATABASE_URL must use the postgres:// or postgresql:// scheme.");
    }

    const database = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    const username = decodeURIComponent(url.username);
    const password = decodeURIComponent(url.password);
    if (!url.hostname || !database || !username || !password) {
        throw new Error("DATABASE_URL must include a host, database, username, and password.");
    }

    const childEnv = { ...process.env };
    delete childEnv.DATABASE_URL;
    const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
    Object.assign(childEnv, {
        PGHOST: url.hostname,
        PGPORT: url.port || "5432",
        PGDATABASE: database,
        PGUSER: username,
        PGPASSWORD: password,
        PGSSLMODE: url.searchParams.get("sslmode")
            || (localHosts.has(url.hostname) ? "disable" : "require"),
        PGCONNECT_TIMEOUT: "15",
    });

    return {
        env: childEnv,
        host: url.hostname,
        port: url.port || "5432",
        database,
    };
}

function run(command, args, env, stdio = "inherit") {
    return new Promise((resolveRun, rejectRun) => {
        const child = spawn(command, args, { env, stdio });
        child.once("error", (error) => {
            rejectRun(new Error(`Unable to start ${command}: ${error.message}`));
        });
        child.once("exit", (code, signal) => {
            if (code === 0) {
                resolveRun();
                return;
            }
            rejectRun(new Error(
                `${command} failed${signal ? ` with signal ${signal}` : ` with exit code ${code}`}.`,
            ));
        });
    });
}

function capture(command, args, env) {
    return new Promise((resolveCapture, rejectCapture) => {
        const child = spawn(command, args, {
            env,
            stdio: ["ignore", "pipe", "inherit"],
        });
        const chunks = [];
        child.stdout.on("data", (chunk) => chunks.push(chunk));
        child.once("error", (error) => {
            rejectCapture(new Error(`Unable to start ${command}: ${error.message}`));
        });
        child.once("exit", (code, signal) => {
            if (code === 0) {
                resolveCapture(Buffer.concat(chunks).toString("utf8"));
                return;
            }
            rejectCapture(new Error(
                `${command} failed${signal ? ` with signal ${signal}` : ` with exit code ${code}`}.`,
            ));
        });
    });
}

async function validateArchive(path, env) {
    await run("pg_restore", ["--list", path], env, ["ignore", "ignore", "inherit"]);
}

async function createRestoreList(archive, env) {
    const listing = await capture("pg_restore", ["--list", archive], env);
    let publicSchemaEntryFound = false;
    const entries = listing.split(/\r?\n/).filter((line) => {
        if (/^\s*\d+;\s+\d+\s+\d+\s+SCHEMA\s+-\s+public(?:\s|$)/i.test(line)) {
            publicSchemaEntryFound = true;
            return false;
        }
        return true;
    });
    if (!publicSchemaEntryFound) {
        throw new Error("The archive does not contain the public schema definition.");
    }

    const directory = await mkdtemp(join(tmpdir(), "hope-db-restore-"));
    const listPath = join(directory, "restore.toc");
    try {
        await writeFile(listPath, entries.join("\n"), { mode: 0o600 });
    } catch (error) {
        await rm(directory, { recursive: true, force: true });
        throw error;
    }
    return { directory, listPath };
}

async function makeBackup(outputArg, connection) {
    const timestamp = new Date().toISOString().replaceAll(/[:.]/g, "-");
    const output = resolve(outputArg || `backups/hope-public-${timestamp}.dump`);

    try {
        await access(output);
        throw new Error(`Backup file already exists: ${output}`);
    } catch (error) {
        if (error.code !== "ENOENT") {
            throw error;
        }
    }

    await mkdir(dirname(output), { recursive: true, mode: 0o700 });
    process.umask(0o077);

    console.log(`Backing up public schema from ${connection.host}:${connection.port}/${connection.database}`);
    try {
        await run("pg_dump", [
            "--format=custom",
            "--schema=public",
            "--no-owner",
            "--file",
            output,
        ], connection.env);

        const file = await stat(output);
        if (!file.isFile() || file.size === 0) {
            throw new Error("pg_dump completed but produced an empty backup file.");
        }
        await validateArchive(output, connection.env);
    } catch (error) {
        await unlink(output).catch((unlinkError) => {
            if (unlinkError.code !== "ENOENT") {
                throw unlinkError;
            }
        });
        throw error;
    }

    console.log(`Backup verified: ${output}`);
}

async function confirmRestore(connection) {
    if (!stdin.isTTY || !stdout.isTTY) {
        throw new Error("Restore requires an interactive terminal for confirmation.");
    }

    const challenge = `RESTORE ${connection.host}:${connection.port}/${connection.database}`;
    console.warn(`This replaces objects in the public schema on ${connection.host}:${connection.port}/${connection.database}.`);
    console.warn("Other schemas, including Supabase Auth and Storage, are not included.");
    console.warn("Only restore a backup from a trusted source.");

    const prompt = createInterface({ input: stdin, output: stdout });
    try {
        const answer = await new Promise((resolveQuestion) => {
            prompt.question(`Type "${challenge}" to continue: `, resolveQuestion);
        });
        if (answer !== challenge) {
            throw new Error("Restore cancelled: confirmation did not match.");
        }
    } finally {
        prompt.close();
    }
}

async function restoreBackup(archiveArg, connection) {
    if (!archiveArg) {
        throw new Error("Provide the path to a .dump archive to restore.");
    }

    const archive = resolve(archiveArg);
    const file = await stat(archive).catch((error) => {
        if (error.code === "ENOENT") {
            throw new Error(`Backup file does not exist: ${archive}`);
        }
        throw error;
    });
    if (!file.isFile() || file.size === 0) {
        throw new Error(`Backup must be a non-empty file: ${archive}`);
    }

    await validateArchive(archive, connection.env);
    await confirmRestore(connection);

    console.log(`Restoring public schema to ${connection.host}:${connection.port}/${connection.database}`);
    const restoreList = await createRestoreList(archive, connection.env);
    try {
        await run("pg_restore", [
            "--clean",
            "--if-exists",
            "--no-owner",
            "--no-privileges",
            "--schema=public",
            "--use-list",
            restoreList.listPath,
            "--exit-on-error",
            "--single-transaction",
            archive,
        ], connection.env);
    } finally {
        await rm(restoreList.directory, { recursive: true, force: true });
    }
    console.log("Public schema restore completed.");
}

async function main() {
    const [action, ...args] = process.argv.slice(2);
    if (action === "--help" || action === "-h") {
        console.log(usage);
        return;
    }
    if (action !== "backup" && action !== "restore") {
        throw new Error(usage);
    }

    const connection = getConnection();
    if (action === "backup") {
        if (args.length > 1) {
            throw new Error("Backup accepts at most one output path.");
        }
        await makeBackup(args[0], connection);
        return;
    }
    if (args.length !== 1) {
        throw new Error("Restore requires exactly one archive path.");
    }
    await restoreBackup(args[0], connection);
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
