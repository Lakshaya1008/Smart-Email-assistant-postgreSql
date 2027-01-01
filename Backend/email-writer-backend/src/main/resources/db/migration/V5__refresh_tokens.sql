-- Sign-ins that renew themselves. Only a hash of each token is kept.
-- family_id ties together the tokens that replaced one another since one sign-in.
-- token_version is the account's when that sign-in was made: signing out raises it, which ends them all.
CREATE TABLE refresh_tokens (
    token_hash    varchar(64) PRIMARY KEY,
    user_id       bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    family_id     uuid NOT NULL,
    token_version integer NOT NULL,
    expires_at    bigint NOT NULL,
    rotated_at    bigint
);

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens (user_id);
CREATE INDEX idx_refresh_tokens_family ON refresh_tokens (family_id);
CREATE INDEX idx_refresh_tokens_expires ON refresh_tokens (expires_at);
