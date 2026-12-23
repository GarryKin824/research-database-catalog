CREATE TABLE `peer_handshake` (
	`id` text PRIMARY KEY NOT NULL,
	`box` text NOT NULL,
	`expires` integer NOT NULL
);
