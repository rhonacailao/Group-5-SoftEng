import { useEffect, useRef, useState } from "react";
import TextField from "./TextField";
import ErrorBanner from "./ErrorBanner";
import type { ErrorInfo } from "../lib/errorInfo";

export type UserFormValues = {
  firstName: string;
  lastName: string;
  email: string;
  role: "user" | "admin";
};

type UserDialogProps = {
  /** Existing values when editing; leave out when adding */
  initial?: Omit<UserFormValues, "role">;
  /** Adding only: a Superadmin may add an Admin, an Admin can only add Users */
  canPickRole?: boolean;
  /** Problems the server tied to one field, keyed by firstName / lastName / email / role */
  fieldErrors?: Record<string, string>;
  /** Anything else the server said (no permission, server down), shown above the buttons */
  error?: ErrorInfo | null;
  /** True while the request is running, so the form cannot be sent twice */
  busy?: boolean;
  onSave: (values: UserFormValues) => void;
  onClose: () => void;
};

// The server's limits (utils/validators.js): names up to 50 characters, email up to 254
const NAME_MAX = 50;
const EMAIL_MAX = 254;

// Field order = the order the server's errors are looked at, so focus goes to the first bad one
const fieldIds: Record<string, string> = {
  firstName: "user-first-name",
  lastName: "user-last-name",
  email: "user-email",
  role: "user-role",
};

/**
 * Add or edit a user. Only name and email can be edited here: the role and the status have
 * their own buttons on the page, so they cannot slip in through this form.
 * Adding sends the person an email with a one-time link to choose a password.
 */
function UserDialog({
  initial,
  canPickRole = false,
  fieldErrors = {},
  error,
  busy = false,
  onSave,
  onClose,
}: UserDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState<UserFormValues>({
    firstName: initial?.firstName ?? "",
    lastName: initial?.lastName ?? "",
    email: initial?.email ?? "",
    role: "user",
  });
  const editing = initial !== undefined;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // When the server refuses the form, move focus to the first field it complains about
  useEffect(() => {
    const first = Object.keys(fieldIds).find((key) => fieldErrors[key]);
    if (first) document.getElementById(fieldIds[first])?.focus();
  }, [fieldErrors]);

  const set = (key: keyof UserFormValues, value: string) =>
    setValues((v) => ({ ...v, [key]: value }));

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // Escape must not close the dialog while the request is running
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      aria-labelledby="user-dialog-title"
      className="m-auto w-full max-w-lg rounded-xl bg-white p-0 text-dark shadow-lg backdrop:bg-dark/60"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          onSave({
            firstName: values.firstName.trim(),
            lastName: values.lastName.trim(),
            email: values.email.trim(),
            role: values.role,
          });
        }}
      >
        <header className="border-b border-light-grey p-6">
          <h2 id="user-dialog-title" className="text-2xl font-bold">
            {editing ? "Edit user" : "Add user"}
          </h2>
          <p className="mt-1 text-sm text-dark-grey">
            {editing
              ? "Change the name or email. Roles and blocking have their own buttons."
              : "They get an email with a link to choose a password. Until then the account stays Pending."}
          </p>
        </header>

        <div className="flex flex-col gap-4 p-6">
          <TextField
            id={fieldIds.firstName}
            label="First name"
            maxLength={NAME_MAX}
            autoComplete="off"
            value={values.firstName}
            error={fieldErrors.firstName}
            onChange={(e) => set("firstName", e.target.value)}
          />
          <TextField
            id={fieldIds.lastName}
            label="Last name"
            maxLength={NAME_MAX}
            autoComplete="off"
            value={values.lastName}
            error={fieldErrors.lastName}
            onChange={(e) => set("lastName", e.target.value)}
          />
          <TextField
            id={fieldIds.email}
            label="Email"
            type="email"
            maxLength={EMAIL_MAX}
            autoComplete="off"
            value={values.email}
            error={fieldErrors.email}
            onChange={(e) => set("email", e.target.value)}
          />

          {!editing && canPickRole && (
            <div className="flex flex-col gap-1">
              <label htmlFor={fieldIds.role} className="text-md font-semibold">
                Role
              </label>
              <div className="relative">
                <select
                  id={fieldIds.role}
                  name={fieldIds.role}
                  value={values.role}
                  aria-invalid={fieldErrors.role ? true : undefined}
                  aria-describedby={fieldErrors.role ? "user-role-error" : undefined}
                  onChange={(e) => set("role", e.target.value)}
                  className="w-full appearance-none rounded-full bg-[#e0d3ca] py-2 pl-4 pr-11 text-dark focus:outline-none focus:ring-2 focus:ring-fire-light"
                >
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
                <i
                  className="fa-solid fa-chevron-down pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-dark-grey"
                  aria-hidden="true"
                />
              </div>
              {fieldErrors.role && (
                <p id="user-role-error" className="text-sm text-red-800">
                  {fieldErrors.role}
                </p>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="px-6 pb-4">
            <ErrorBanner title={error.title} message={error.message} />
          </div>
        )}

        <footer className="flex justify-end gap-3 border-t border-light-grey p-6">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            disabled={busy}
            className="rounded-md border border-light-grey bg-white px-4 py-2 transition-colors duration-200 ease-in-out hover:bg-light-grey disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-fire px-4 py-2 text-white shadow-lg transition-colors duration-200 ease-in-out hover:bg-fire-light disabled:opacity-60"
          >
            {busy ? "Saving..." : editing ? "Save changes" : "Add user"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

export default UserDialog;
