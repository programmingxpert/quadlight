-- Development fixture. All sessions, dates and rooms below are simulated.
-- The links point to the original Alliance events that inspired each session.
CREATE TABLE events (
    event_id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    starts_at TEXT NOT NULL,
    venue TEXT NOT NULL,
    kind TEXT NOT NULL,
    topic TEXT NOT NULL,
    source_title TEXT NOT NULL,
    source_url TEXT NOT NULL
);
INSERT INTO events (title, starts_at, venue, kind, topic, source_title, source_url) VALUES
('Mobile app prototyping', '2026-12-04T11:00', 'Computing Lab 1', 'workshop', 'technical', 'AllianceNova', 'https://www.alliance.edu.in/au-events/alliance-nova-2026/index.html'),
('Robotics prototyping', '2026-12-08T10:00', 'Engineering Studio 2', 'workshop', 'technical', 'AllianceNova', 'https://www.alliance.edu.in/au-events/alliance-nova-2026/index.html'),
('Campus illustration studio', '2026-12-09T14:00', 'Design Studio 1', 'workshop', 'creative', 'AllianceNova', 'https://www.alliance.edu.in/au-events/alliance-nova-2026/index.html'),
('Energy storage systems', '2026-12-10T14:30', 'Energy Systems Lab', 'workshop', 'technical', 'Advanced Energy Transition Workshop', 'https://www.alliance.edu.in/au-events/advanced-energy-transition-workshop/'),
('Research poster forum', '2026-12-11T11:00', 'Seminar Hall B', 'symposium', 'technical', 'Alliance Doctoral Research and Innovation Symposium', 'https://www.alliance.edu.in/au-events/adris2026/'),
('Digital fabrication', '2026-12-14T09:30', 'Design Studio 1', 'workshop', 'technical', 'AllianceNova', 'https://www.alliance.edu.in/au-events/alliance-nova-2026/index.html');
