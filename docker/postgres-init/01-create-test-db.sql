-- Runs once, when the local database container is first created.
-- A separate database for automated tests, so tests never touch dev data.
CREATE DATABASE booking_test OWNER booking;
