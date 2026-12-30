-- Initial catalog seed for the first deployment. Keep this migration append-only for existing installations.

INSERT INTO "tools" ("code", "relapse_level", "title", "description", "icon", "sort_order") VALUES
('breathing', 'trigger', 'Técnicas de respiración', 'Respira lentamente y vuelve al momento presente.', 'wind', 10),
('grounding', 'trigger', 'Anclaje sensorial', 'Nombra lo que ves, escuchas y sientes a tu alrededor.', 'anchor', 20),
('walk', 'safe', 'Salir a caminar', 'Da un paseo breve en un lugar seguro.', 'footprints', 30),
('trusted_person', 'warning', 'Contactar a alguien', 'Habla con una persona de confianza y pide compañía.', 'users', 40);
