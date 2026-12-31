-- How many free tries each visitor's browser has used. Only a hash of its cookie is kept.
CREATE TABLE guest_visitors (
    visitor_hash varchar(64) PRIMARY KEY,
    tries        integer NOT NULL
);
