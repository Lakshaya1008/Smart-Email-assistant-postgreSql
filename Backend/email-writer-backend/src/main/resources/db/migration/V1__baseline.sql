-- The tables as Hibernate had created them before migrations were introduced.
-- Databases that already have them are marked as being at this version and skip this file.
CREATE TABLE users (
    id         bigserial PRIMARY KEY,
    created_at timestamp(6),
    email      varchar(255) NOT NULL UNIQUE,
    first_name varchar(255),
    is_active  boolean,
    last_name  varchar(255),
    password   varchar(255) NOT NULL,
    username   varchar(255) NOT NULL UNIQUE
);

CREATE SEQUENCE saved_reply_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE saved_replies (
    id            bigint PRIMARY KEY,
    created_at    timestamp(6),
    email_content text,
    email_subject varchar(500),
    is_favorite   boolean,
    language      varchar(10),
    reply_text    text,
    summary       text,
    tone          varchar(255),
    user_id       bigint NOT NULL REFERENCES users (id)
);

CREATE INDEX idx_saved_reply_user_id ON saved_replies (user_id);
