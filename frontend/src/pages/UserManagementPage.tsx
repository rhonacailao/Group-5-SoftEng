import { useCallback, useEffect, useState } from "react";
import { useAuthStore } from "../store/authStore";
import RightsDialog from "../components/RightsDialog";
import UserDialog, { type UserFormValues } from "../components/UserDialog";
import ConfirmDialog from "../components/ConfirmDialog";
import EmptyState from "../components/EmptyState";
import ErrorBanner from "../components/ErrorBanner";
import { ToastRegion } from "../components/Toast";
import Card from "../components/Card";
import Badge, { type BadgeVariant } from "../components/Badge";
import { api, ApiError } from "../lib/api";
import { describeError, type ErrorInfo } from "../lib/errorInfo";
import { useToasts } from "../lib/useToasts";
import { canManage, isSuperadmin, type Role } from "../lib/roles";

// One row as the back end sends it (GET /api/users).
type ApiUser = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  role: Role;
  status: "Pending" | "Active" | "Inactive" | "Rejected";
  isBlocked: boolean;
  awaitingApproval: boolean;
};

type ListResponse = { ok: true; users: ApiUser[]; total: number };

type ManagedUser = {
  id: number;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  role: Role;
  status: ApiUser["status"];
  blocked: boolean;
  awaitingApproval: boolean;
};

const toManaged = (u: ApiUser): ManagedUser => ({
  id: u.id,
  firstName: u.firstName,
  lastName: u.lastName,
  name: `${u.firstName} ${u.lastName}`.trim(),
  email: u.email,
  role: u.role,
  status: u.status,
  blocked: u.isBlocked,
  awaitingApproval: u.awaitingApproval,
});

const roleVariant: Record<Role, BadgeVariant> = {
  superadmin: "dark",
  admin: "neutral",
  user: "accent",
};

const PAGE_SIZE = 10;
const FIELD_KEYS = ["firstName", "lastName", "email", "role"];

const actionButton =
  "rounded-md border border-light-grey bg-white px-3 py-1 text-sm transition-colors duration-200 ease-in-out hover:bg-light-grey disabled:opacity-60";

// What the Add / Edit dialog is doing right now
type DialogState = { mode: "add" } | { mode: "edit"; user: ManagedUser } | null;

// A question waiting for a yes: blocking someone, or changing their role
type PendingConfirm =
  | { kind: "block"; user: ManagedUser }
  | { kind: "role"; user: ManagedUser; role: "admin" | "user" }
  | null;

function UserManagementPage() {
  const viewerRole = useAuthStore((s) => s.user?.role) as Role | undefined;
  const { toasts, notify } = useToasts();

  const [data, setData] = useState<{
    users: ManagedUser[];
    total: number;
  } | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  // Two kinds of error, so a reload can never wipe out why an action was refused:
  //   actionError = a block / approve / role change / save was refused (stays until dismissed)
  //   listError   = the list could not be loaded (clears the next time a load works)
  const [actionError, setActionError] = useState<ErrorInfo | null>(null);
  const [listError, setListError] = useState<ErrorInfo | null>(null);

  const [editingRights, setEditingRights] = useState<ManagedUser | null>(null);

  // Add / Edit dialog
  const [dialog, setDialog] = useState<DialogState>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [dialogError, setDialogError] = useState<ErrorInfo | null>(null);
  const [saving, setSaving] = useState(false);

  // Confirm dialog (block, role change)
  const [pending, setPending] = useState<PendingConfirm>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<ErrorInfo | null>(null);

  // The list: asks the server again whenever the search, the page or reloadKey changes.
  // Typing in the search box waits a moment so we do not send a request for every key.
  // Admins never receive Superadmin rows from the server.
  useEffect(() => {
    let stale = false;
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (query.trim()) params.set("search", query.trim());
    const timer = setTimeout(
      () => {
        api<ListResponse>(`/api/users?${params}`)
          .then((res) => {
            if (stale) return;
            setData({ users: res.users.map(toManaged), total: res.total });
            setListError(null);
          })
          .catch((err) => {
            if (!stale) setListError(describeError(err));
          });
      },
      query ? 300 : 0,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, page, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // ---------- add and edit ----------
  const openDialog = (state: DialogState) => {
    setFieldErrors({});
    setDialogError(null);
    setActionError(null);
    setDialog(state);
  };

  // POST /api/users (Add) and PATCH /api/users/:id (Edit). The server checks every field and
  // answers { errors: { email: "..." } }, which is shown under the matching field.
  const save = async (values: UserFormValues) => {
    if (!dialog || saving) return;
    setSaving(true);
    setFieldErrors({});
    setDialogError(null);
    try {
      if (dialog.mode === "add") {
        const body: Record<string, string> = {
          firstName: values.firstName,
          lastName: values.lastName,
          email: values.email,
        };
        // Only a Superadmin may choose; the server makes everyone else's new user a plain User
        if (isSuperadmin(viewerRole)) body.role = values.role;
        const res = await api<{ ok: true; user: ApiUser; emailSent: boolean }>(
          "/api/users",
          { method: "POST", body },
        );
        const name = toManaged(res.user).name;
        if (res.emailSent) {
          notify(`Added ${name}. They were emailed a link to choose a password.`);
        } else {
          setActionError({
            title: `Added ${name}, but the email did not send.`,
            message: `The account exists as Pending, but ${res.user.email} has no link to choose a password yet.`,
          });
        }
        setPage(1); // the newest user is listed first
      } else {
        const u = dialog.user;
        // Send only what changed; if nothing did, just close
        const changes: Record<string, string> = {};
        if (values.firstName !== u.firstName) changes.firstName = values.firstName;
        if (values.lastName !== u.lastName) changes.lastName = values.lastName;
        if (values.email !== u.email) changes.email = values.email;
        if (Object.keys(changes).length > 0) {
          await api(`/api/users/${u.id}`, { method: "PATCH", body: changes });
          notify(`Saved the changes to ${`${values.firstName} ${values.lastName}`.trim()}.`);
        }
      }
      setDialog(null);
      reload();
    } catch (err) {
      const errors = err instanceof ApiError ? err.errors : undefined;
      if (errors && FIELD_KEYS.some((k) => errors[k])) {
        setFieldErrors(errors);
      } else {
        setDialogError(describeError(err));
      }
    } finally {
      setSaving(false);
    }
  };

  // ---------- block, unblock, approve, role ----------
  // Unblock gives access back, so it needs no question. Block asks first (see below).
  const unblock = async (u: ManagedUser) => {
    setActionError(null);
    try {
      await api(`/api/users/${u.id}/unblock`, { method: "PATCH" });
      notify(`Unblocked ${u.name}.`);
      reload();
    } catch (err) {
      setActionError(describeError(err));
    }
  };

  // Superadmin only: PATCH /api/users/:id/approve (the person gets an email to set a password).
  const approve = async (u: ManagedUser) => {
    setActionError(null);
    try {
      await api(`/api/users/${u.id}/approve`, { method: "PATCH" });
      notify(`Approved ${u.name}. They were emailed a link to choose a password.`);
      reload();
    } catch (err) {
      setActionError(describeError(err));
    }
  };

  const ask = (next: PendingConfirm) => {
    setConfirmError(null);
    setActionError(null);
    setPending(next);
  };

  // Block: PATCH /api/users/:id/block (also signs the person out right away).
  // Role (Superadmin only): PATCH /api/users/:id/role. The server refuses people who are not
  // Active yet; its reason shows inside the dialog so it can be read before closing.
  const confirmPending = async () => {
    if (!pending || confirming) return;
    setConfirming(true);
    setConfirmError(null);
    try {
      if (pending.kind === "block") {
        await api(`/api/users/${pending.user.id}/block`, { method: "PATCH" });
        notify(`Blocked ${pending.user.name}. They were signed out.`);
      } else {
        await api(`/api/users/${pending.user.id}/role`, {
          method: "PATCH",
          body: { role: pending.role },
        });
        notify(
          `${pending.user.name} is now ${pending.role === "admin" ? "an Admin" : "a plain User"}.`,
        );
      }
      setPending(null);
      reload();
    } catch (err) {
      setConfirmError(describeError(err));
    } finally {
      setConfirming(false);
    }
  };

  // The dialog already saved the rights on the server (PUT /api/users/:id/rights)
  const rightsSaved = () => {
    const name = editingRights?.name ?? "the user";
    setEditingRights(null);
    notify(`Saved the rights of ${name}. They apply on their next click.`);
  };

  // Admins never see Superadmin accounts. Superadmins see everyone.
  const rows = (data?.users ?? []).filter(
    (u) => isSuperadmin(viewerRole) || u.role !== "superadmin",
  );
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const loading = data === null && !listError;
  const loadFailed = listError !== null && data === null;
  const filtering = query.trim() !== "";
  const colCount = 5;

  const description = isSuperadmin(viewerRole)
    ? "Superadmin: manage Users and Admins. Other Superadmin accounts cannot be modified."
    : "Admin: manage Users only. Superadmin accounts are hidden and cannot be modified.";

  return (
    <section aria-labelledby="um-title" className="flex flex-col gap-6">
      <header>
        <h1 id="um-title" className="text-5xl font-bold leading-none">
          User Management
        </h1>
        <p className="mt-2 text-sm text-dark-grey">{description}</p>
      </header>

      {/* Error state: each message says what failed and, where it helps, how to get out */}
      {actionError && (
        <ErrorBanner
          title={actionError.title}
          message={actionError.message}
          onDismiss={() => setActionError(null)}
        />
      )}
      {listError && data && (
        <ErrorBanner
          title={listError.title}
          message={listError.message}
          onRetry={reload}
        />
      )}

      {/*----------Toolbar: search, add----------*/}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <div className="relative">
          <i
            className="fa-solid fa-magnifying-glass pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dark-grey"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search name or email..."
            aria-label="Search users by name or email"
            className="w-64 rounded-full bg-[#e0d3ca] py-2 pl-9 pr-3 placeholder:text-dark-grey focus:outline-none focus:ring-2 focus:ring-fire-light"
          />
        </div>
        <button
          type="button"
          onClick={() => openDialog({ mode: "add" })}
          className="flex items-center gap-2 rounded-md bg-fire px-4 py-2 text-white shadow-lg transition-colors duration-200 ease-in-out hover:bg-fire-light"
        >
          <i className="fa-solid fa-plus" aria-hidden="true" />
          Add user
        </button>
      </div>

      {/*----------Table----------*/}
      <Card className="overflow-x-auto p-2">
        <table className="w-full min-w-[40rem] text-left">
          <caption className="sr-only">Users</caption>
          <thead className="text-sm text-dark-grey">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">
                Name
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Email
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Role
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Status
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr className="border-t border-light-grey">
                <td
                  colSpan={colCount}
                  className="px-4 py-8 text-center text-dark-grey"
                >
                  Loading users...
                </td>
              </tr>
            )}
            {/* Error state, first load: the table itself explains and offers a retry */}
            {loadFailed && (
              <tr className="border-t border-light-grey">
                <td colSpan={colCount}>
                  <EmptyState
                    icon="fa-triangle-exclamation"
                    title="Couldn't load the users"
                    action={
                      <button
                        type="button"
                        onClick={reload}
                        className={actionButton}
                      >
                        Try again
                      </button>
                    }
                  >
                    {listError.message}
                  </EmptyState>
                </td>
              </tr>
            )}
            {/* Empty state: a search with no match, or no users at all */}
            {!loading && !loadFailed && rows.length === 0 && (
              <tr className="border-t border-light-grey">
                <td colSpan={colCount}>
                  {filtering ? (
                    <EmptyState
                      icon="fa-magnifying-glass"
                      title="No users match your search"
                      action={
                        <button
                          type="button"
                          onClick={() => {
                            setQuery("");
                            setPage(1);
                          }}
                          className={actionButton}
                        >
                          Clear search
                        </button>
                      }
                    >
                      Try a different name or email, or clear the search.
                    </EmptyState>
                  ) : (
                    <EmptyState
                      icon="fa-users"
                      title="No users yet"
                      action={
                        <button
                          type="button"
                          onClick={() => openDialog({ mode: "add" })}
                          className={actionButton}
                        >
                          Add the first user
                        </button>
                      }
                    >
                      Add a user to get started.
                    </EmptyState>
                  )}
                </td>
              </tr>
            )}
            {rows.map((u) => {
              const manageable = canManage(viewerRole, u.role);
              return (
                <tr key={u.id} className="border-t border-light-grey">
                  <th scope="row" className="px-4 py-3 font-semibold">
                    {u.name}
                  </th>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3">
                    <Badge variant={roleVariant[u.role]} className="capitalize">
                      {u.role}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        u.blocked
                          ? "danger"
                          : u.status === "Active"
                            ? "success"
                            : "warning"
                      }
                    >
                      {u.blocked
                        ? "Blocked"
                        : u.awaitingApproval
                          ? "Awaiting approval"
                          : u.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    {manageable ? (
                      <div className="flex flex-wrap gap-2">
                        {u.awaitingApproval && isSuperadmin(viewerRole) && (
                          <button
                            type="button"
                            onClick={() => approve(u)}
                            aria-label={`Approve ${u.name}`}
                            className={actionButton}
                          >
                            Approve
                          </button>
                        )}
                        {isSuperadmin(viewerRole) &&
                          u.status === "Active" &&
                          !u.awaitingApproval &&
                          (u.role === "user" || u.role === "admin") && (
                            <button
                              type="button"
                              onClick={() =>
                                ask({
                                  kind: "role",
                                  user: u,
                                  role: u.role === "user" ? "admin" : "user",
                                })
                              }
                              aria-label={`${u.role === "user" ? "Make admin" : "Make user"}: ${u.name}`}
                              className={actionButton}
                            >
                              {u.role === "user" ? "Make admin" : "Make user"}
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() =>
                            u.blocked ? unblock(u) : ask({ kind: "block", user: u })
                          }
                          aria-label={`${u.blocked ? "Unblock" : "Block"} ${u.name}`}
                          className={actionButton}
                        >
                          {u.blocked ? "Unblock" : "Block"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActionError(null);
                            setEditingRights(u);
                          }}
                          aria-label={`Rights of ${u.name}`}
                          className={actionButton}
                        >
                          Rights
                        </button>
                        <button
                          type="button"
                          onClick={() => openDialog({ mode: "edit", user: u })}
                          aria-label={`Edit ${u.name}`}
                          className={actionButton}
                        >
                          Edit
                        </button>
                      </div>
                    ) : (
                      <span aria-label="No actions available">&mdash;</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      {/*----------Paging----------*/}
      {total > PAGE_SIZE && (
        <nav
          aria-label="Pagination"
          className="flex items-center justify-between px-2 text-sm text-dark-grey"
        >
          <span>
            Showing {(page - 1) * PAGE_SIZE + 1}–
            {Math.min(total, page * PAGE_SIZE)} of {total}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={actionButton}
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <span>
              Page {page} of {pageCount}
            </span>
            <button
              type="button"
              className={actionButton}
              disabled={page >= pageCount}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </nav>
      )}

      {dialog && (
        <UserDialog
          key={dialog.mode === "edit" ? dialog.user.id : "add"}
          initial={
            dialog.mode === "edit"
              ? {
                  firstName: dialog.user.firstName,
                  lastName: dialog.user.lastName,
                  email: dialog.user.email,
                }
              : undefined
          }
          canPickRole={isSuperadmin(viewerRole)}
          fieldErrors={fieldErrors}
          error={dialogError}
          busy={saving}
          onSave={save}
          onClose={() => setDialog(null)}
        />
      )}

      {pending && (
        <ConfirmDialog
          title={
            pending.kind === "block"
              ? `Block ${pending.user.name}?`
              : pending.role === "admin"
                ? `Make ${pending.user.name} an Admin?`
                : `Make ${pending.user.name} a plain User?`
          }
          confirmLabel={
            pending.kind === "block"
              ? "Block user"
              : pending.role === "admin"
                ? "Make admin"
                : "Make user"
          }
          busyLabel={pending.kind === "block" ? "Blocking..." : "Saving..."}
          tone={pending.kind === "block" ? "danger" : "default"}
          busy={confirming}
          error={confirmError}
          onConfirm={confirmPending}
          onCancel={() => {
            setPending(null);
            setConfirmError(null);
          }}
        >
          {pending.kind === "block"
            ? "They will be signed out right away and cannot sign in until someone unblocks them. Nothing is deleted, and you can unblock them at any time."
            : pending.role === "admin"
              ? "Admins can manage Users and their rights. You can change this back later."
              : "They will no longer be able to manage other users. You can change this back later."}
        </ConfirmDialog>
      )}

      {editingRights && (
        <RightsDialog
          userId={editingRights.id}
          personName={editingRights.name}
          onSaved={rightsSaved}
          onClose={() => setEditingRights(null)}
        />
      )}

      <ToastRegion toasts={toasts} />
    </section>
  );
}

export default UserManagementPage;
