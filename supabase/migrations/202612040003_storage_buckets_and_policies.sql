-- ============================================================================
-- Bpori.com (বই পড়ি) — Phase 2 Supabase Storage Buckets & Path-Scoped RLS
-- Object path convention: <institution_id>/<category>/<filename>
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'institution-assets',
    'institution-assets',
    false,
    5242880, -- 5 MB
    array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
  ),
  (
    'payment-receipts',
    'payment-receipts',
    false,
    5242880, -- 5 MB
    array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
  )
on conflict (id) do nothing;

-- Institution assets (student photos, institution logos, generated PDFs)
-- First path folder MUST be the institution UUID.
create policy institution_assets_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'institution-assets'
    and (
      (select private.is_super_admin())
      or (select private.is_institution_member((storage.foldername(name))[1]::uuid))
    )
  );

create policy institution_assets_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'institution-assets'
    and (
      (select private.is_super_admin())
      or (select private.has_institution_permission((storage.foldername(name))[1]::uuid, 'edit_students'))
      or (select private.has_institution_role((storage.foldername(name))[1]::uuid, array['institution_admin']))
    )
  );

-- Storage upsert requires SELECT + INSERT + UPDATE
create policy institution_assets_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'institution-assets'
    and (
      (select private.is_super_admin())
      or (select private.has_institution_permission((storage.foldername(name))[1]::uuid, 'edit_students'))
      or (select private.has_institution_role((storage.foldername(name))[1]::uuid, array['institution_admin']))
    )
  )
  with check (
    bucket_id = 'institution-assets'
    and (
      (select private.is_super_admin())
      or (select private.has_institution_permission((storage.foldername(name))[1]::uuid, 'edit_students'))
      or (select private.has_institution_role((storage.foldername(name))[1]::uuid, array['institution_admin']))
    )
  );

create policy institution_assets_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'institution-assets'
    and (
      (select private.is_super_admin())
      or (select private.has_institution_role((storage.foldername(name))[1]::uuid, array['institution_admin']))
    )
  );

-- Payment receipts (Institution Admin uploads; Super Admin verifies)
create policy payment_receipts_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'payment-receipts'
    and (
      (select private.is_super_admin())
      or (select private.has_institution_role((storage.foldername(name))[1]::uuid, array['institution_admin']))
    )
  );

create policy payment_receipts_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'payment-receipts'
    and (
      (select private.is_super_admin())
      or (select private.has_institution_role((storage.foldername(name))[1]::uuid, array['institution_admin']))
    )
  );
