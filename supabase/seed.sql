-- Catalogue for the build test. Prices in CAD cents.
insert into public.products (name, description, category, icon, price_cents, sort) values
  ('Espresso beans 1 kg', 'Medium-dark roast, whole bean', 'Coffee', 'coffee', 2899, 1),
  ('Oat milk, case of 6', 'Barista edition, 1 L cartons', 'Dairy-free', 'milk', 2199, 2),
  ('Paper cups 12 oz, 50 pack', 'Compostable, with lids', 'Packaging', 'cup-soda', 1450, 3),
  ('Takeout boxes, 25 pack', 'Kraft, grease-resistant', 'Packaging', 'package', 1675, 4),
  ('Nitrile gloves, 100 pack', 'Food-safe, size M', 'Safety', 'hand', 1299, 5),
  ('Surface sanitizer 1 L', 'Food-contact safe, no rinse', 'Cleaning', 'spray-can', 999, 6),
  ('Spring water, 24 bottles', '500 ml bottles', 'Drinks', 'droplets', 849, 7),
  ('Napkins, 500 pack', 'Two-ply, recycled', 'Packaging', 'layers', 799, 8);
