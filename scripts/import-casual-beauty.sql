-- DML only. Atomic, serialized and additive: existing product slugs are skipped.
DO $catalog_import$
DECLARE
  catalog jsonb := __CATALOG_JSON__::jsonb;
  item jsonb; entry jsonb; option jsonb; photo jsonb; pair record;
  product_id text; type_id text; attribute_id text; value_id text;
  variant_id text; inventory_id text; value_ids text[]; variant_name text;
  stock integer := (catalog->>'stockPerVariant')::integer;
  position integer; photo_position integer; created integer := 0; skipped integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('catalog:casual-beauty-v1'));
  IF NOT EXISTS (SELECT 1 FROM stores WHERE id = 'legacy-store') THEN
    RAISE EXCEPTION 'Expected existing legacy-store; no changes made';
  END IF;
  FOR entry IN SELECT * FROM jsonb_array_elements(catalog->'brands') LOOP
    INSERT INTO brands (id, slug, name, "updatedAt")
    VALUES (gen_random_uuid()::text, entry->>0, entry->>1, now())
    ON CONFLICT (slug) DO NOTHING;
  END LOOP;
  -- Parents precede children in the manifest. Existing categories are preserved.
  FOR entry IN SELECT * FROM jsonb_array_elements(catalog->'categories') LOOP
    INSERT INTO categories (id, slug, name, "parentId", "updatedAt")
    VALUES (gen_random_uuid()::text, entry->>0, entry->>1,
      (SELECT id FROM categories WHERE slug = entry->>2), now())
    ON CONFLICT (slug) DO NOTHING;
  END LOOP;
  FOR entry IN SELECT * FROM jsonb_array_elements('[ ["roupas","Roupas"], ["perfumes","Perfumes"], ["maquiagem","Maquiagem"] ]'::jsonb) LOOP
    INSERT INTO product_types (id, slug, name, "updatedAt")
    VALUES (gen_random_uuid()::text, entry->>0, entry->>1, now())
    ON CONFLICT (slug) DO NOTHING;
  END LOOP;
  FOR item IN SELECT * FROM jsonb_array_elements(catalog->'products') LOOP
    IF EXISTS (SELECT 1 FROM products WHERE slug = item->>'slug') THEN
      skipped := skipped + 1;
      CONTINUE;
    END IF;
    SELECT id INTO STRICT type_id FROM product_types WHERE slug = item->>'type';
    -- Add only the values used by this product. Never change existing labels or flags.
    FOR pair IN
      SELECT key, value FROM jsonb_each(item->'assignments')
      UNION ALL
      SELECT fields.key, fields.value FROM jsonb_array_elements(item->'options') opts,
        LATERAL jsonb_each(opts) fields
    LOOP
      INSERT INTO product_attributes (id, "productTypeId", slug, name, type,
        "isVariantDefining", "isFilterable", position, "updatedAt")
      VALUES (gen_random_uuid()::text, type_id, pair.key,
        CASE pair.key WHEN 'cor' THEN 'Cor' WHEN 'tamanho' THEN 'Tamanho'
          WHEN 'genero' THEN 'Gênero' WHEN 'volume' THEN 'Volume' ELSE 'Tonalidade' END,
        'SELECT', pair.key <> 'genero', true,
        CASE pair.key WHEN 'tamanho' THEN 1 ELSE 0 END, now())
      ON CONFLICT ("productTypeId", slug) DO NOTHING;
      SELECT id INTO STRICT attribute_id FROM product_attributes
        WHERE "productTypeId" = type_id AND slug = pair.key;
      INSERT INTO product_attribute_values (id, "attributeId", slug, value)
      VALUES (gen_random_uuid()::text, attribute_id,
        CASE WHEN jsonb_typeof(pair.value) = 'array' THEN pair.value->>0 ELSE pair.value #>> '{}' END,
        CASE WHEN jsonb_typeof(pair.value) = 'array' THEN pair.value->>1
          WHEN pair.value #>> '{}' = 'feminino' THEN 'Feminino' ELSE 'Masculino' END)
      ON CONFLICT ("attributeId", slug) DO NOTHING;
    END LOOP;
    product_id := gen_random_uuid()::text;
    INSERT INTO products (id, "storeId", name, slug, description, "shortDescription",
      status, "productTypeId", "categoryId", "brandId", "basePrice", "isFeatured",
      metadata, "publishedAt", "updatedAt")
    VALUES (product_id, 'legacy-store', item->>'name', item->>'slug',
      (item->>'description') || E'\n\n' || (catalog->>'disclaimer'), item->>'description',
      'ACTIVE', type_id, (SELECT id FROM categories WHERE slug = item->>'category'),
      (SELECT id FROM brands WHERE slug = item->>'brand'), (item->>'price')::numeric,
      (item->>'featured')::boolean,
      jsonb_build_object('demoCollection', catalog->>'collection', 'illustrative', true,
        'sources', item->'sources', 'stockIsDemo', true), now(), now());
    FOR pair IN SELECT key, value FROM jsonb_each_text(item->'assignments') LOOP
      SELECT a.id, v.id INTO STRICT attribute_id, value_id
      FROM product_attributes a JOIN product_attribute_values v ON v."attributeId" = a.id
      WHERE a."productTypeId" = type_id AND a.slug = pair.key AND v.slug = pair.value;
      INSERT INTO product_attribute_assignments (id, "productId", "attributeId", "attributeValueId")
      VALUES (gen_random_uuid()::text, product_id, attribute_id, value_id);
    END LOOP;
    position := 0;
    FOR option IN SELECT * FROM jsonb_array_elements(item->'options') LOOP
      value_ids := ARRAY[]::text[];
      variant_name := '';
      FOR pair IN SELECT key, value FROM jsonb_each(option) ORDER BY key LOOP
        SELECT v.id INTO STRICT value_id FROM product_attributes a
          JOIN product_attribute_values v ON v."attributeId" = a.id
          WHERE a."productTypeId" = type_id AND a.slug = pair.key AND v.slug = pair.value->>0;
        value_ids := array_append(value_ids, value_id);
        variant_name := concat_ws(' / ', nullif(variant_name, ''), pair.value->>1);
      END LOOP;
      variant_id := gen_random_uuid()::text;
      inventory_id := gen_random_uuid()::text;
      INSERT INTO product_variants (id, "productId", sku, signature, name, price, position,
        weight, width, height, length, metadata, "updatedAt")
      VALUES (variant_id, product_id, upper(item->>'slug') || '-' || (position + 1),
        (SELECT string_agg(val, '|' ORDER BY val COLLATE "C") FROM unnest(value_ids) val),
        variant_name, (item->>'price')::numeric, position,
        (item->'logistics'->>'weight')::numeric, (item->'logistics'->>'width')::numeric,
        (item->'logistics'->>'height')::numeric, (item->'logistics'->>'length')::numeric,
        jsonb_build_object('shippingDemoEstimate', true, 'demoCollection', catalog->>'collection'), now());
      FOR pair IN SELECT key, value FROM jsonb_each(option) LOOP
        SELECT a.id, v.id INTO STRICT attribute_id, value_id FROM product_attributes a
          JOIN product_attribute_values v ON v."attributeId" = a.id
          WHERE a."productTypeId" = type_id AND a.slug = pair.key AND v.slug = pair.value->>0;
        INSERT INTO product_variant_attributes (id, "variantId", "attributeId", "attributeValueId")
        VALUES (gen_random_uuid()::text, variant_id, attribute_id, value_id);
      END LOOP;
      INSERT INTO inventory (id, "variantId", "quantityOnHand", "reorderLevel", "updatedAt")
      VALUES (inventory_id, variant_id, stock, 2, now());
      INSERT INTO inventory_movements (id, "inventoryId", "variantId", type, quantity, reason, metadata)
      VALUES (gen_random_uuid()::text, inventory_id, variant_id, 'IN', stock,
        'Estoque demonstrativo da coleção ' || (catalog->>'collection'),
        jsonb_build_object('demoCollection', catalog->>'collection'));
      position := position + 1;
    END LOOP;
    photo_position := 0;
    FOR photo IN SELECT * FROM jsonb_array_elements(item->'images') LOOP
      value_id := NULL;
      IF photo ? 'attribute' THEN
        SELECT v.id INTO STRICT value_id FROM product_attributes a
          JOIN product_attribute_values v ON v."attributeId" = a.id
          WHERE a."productTypeId" = type_id AND a.slug = photo->>'attribute' AND v.slug = photo->>'value';
      END IF;
      INSERT INTO product_images (id, "productId", url, alt, position, "isPrimary", "attributeValueId")
      VALUES (gen_random_uuid()::text, product_id, photo->>'url', photo->>'alt',
        photo_position, photo_position = 0, value_id);
      photo_position := photo_position + 1;
    END LOOP;
    created := created + 1;
  END LOOP;
  RAISE NOTICE 'Catalog import: % created, % skipped', created, skipped;
END $catalog_import$;
