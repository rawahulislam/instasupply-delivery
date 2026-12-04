-- InstaSupply sells construction supplies to jobsites, so the demo catalogue
-- does too. Earlier products are deactivated, not deleted: past orders keep
-- their own copy of names and prices in order_items. Prices in CAD cents.
update public.products set active = false;

insert into public.products (name, description, category, icon, price_cents, sort) values
  ('2x4 x 8 ft SPF studs, 10 pack', 'Kiln-dried, construction grade', 'Lumber', 'ruler', 5980, 1),
  ('Plywood 4x8, 1/2 in', 'Spruce sheathing, exterior glue', 'Lumber', 'layers', 4295, 2),
  ('Drywall 4x8, 1/2 in, 5 sheets', 'Regular gypsum board', 'Drywall & Paint', 'brick-wall', 8950, 3),
  ('Joint compound, 17 L', 'All-purpose, pre-mixed', 'Drywall & Paint', 'paint-bucket', 2398, 4),
  ('Interior paint, 3.78 L', 'White eggshell, low VOC', 'Drywall & Paint', 'paint-roller', 5499, 5),
  ('Drywall screws, 1 lb', '#6 x 1-1/4 in, coarse thread', 'Fasteners', 'nut', 1297, 6),
  ('Framing nails, 5 lb', '3-1/4 in, hot-dip galvanized', 'Fasteners', 'hammer', 2449, 7),
  ('Concrete mix, 30 kg', 'Just add water, 25 MPa', 'Concrete', 'cylinder', 897, 8),
  ('NMD90 14/2 wire, 75 m', 'Copper, for 15 A circuits', 'Electrical', 'cable', 11900, 9),
  ('LED pot lights, 4 pack', '4 in, dimmable, IC rated', 'Electrical', 'lightbulb', 4997, 10),
  ('PEX pipe 1/2 in, 100 ft', 'Red, for hot water lines', 'Plumbing', 'droplet', 4599, 11),
  ('Hard hat, Type 1', 'CSA Z94.1, ratchet suspension', 'Safety', 'hard-hat', 2499, 12),
  ('Safety glasses, 12 pack', 'Clear, anti-fog, CSA Z94.3', 'Safety', 'glasses', 3299, 13);
