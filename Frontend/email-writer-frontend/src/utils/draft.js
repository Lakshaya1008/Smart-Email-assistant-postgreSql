// What is typed in the email form, kept in memory only, so that a sign-in that ends does not take it away.
let owner = null;
let kept = null;

// Called at every sign-in. Another person gets an empty form, never what was typed before.
// What a visitor typed in the free trial has no owner yet, and goes with whoever signs in next.
export const draftBelongsTo = (username) => {
  if (owner !== null && owner !== username) kept = null;
  owner = username;
};

// The free trial is open to anyone at this browser, so it never starts with an account's draft.
export const startGuestDraft = () => {
  if (owner !== null) kept = null;
  owner = null;
};

export const keepDraft = (values) => { kept = values; };
export const keptDraft = () => kept;
export const dropDraft = () => { kept = null; };
