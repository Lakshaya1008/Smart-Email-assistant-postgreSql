// What is typed in the email form, kept in memory only, so that a sign-in that ends does not take it away.
let owner = null;
let kept = null;

// Called at every sign-in. Another person gets an empty form, never what was typed before.
export const draftBelongsTo = (username) => {
  if (owner !== username) kept = null;
  owner = username;
};

export const keepDraft = (values) => { kept = values; };
export const keptDraft = () => kept;
export const dropDraft = () => { kept = null; };
