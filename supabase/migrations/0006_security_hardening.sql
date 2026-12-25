-- 0006_security_hardening.sql
-- Restricts Storage bucket write/update/delete operations to org_admin / event_coordinator
-- belonging to the organization folder prefix: <organization_id>/...

DROP POLICY IF EXISTS "auth_upload_assets" ON storage.objects;
DROP POLICY IF EXISTS "auth_update_assets" ON storage.objects;
DROP POLICY IF EXISTS "auth_delete_assets" ON storage.objects;

CREATE POLICY "org_upload_assets" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id IN ('organization-assets', 'event-assets')
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.has_org_role(
      auth.uid(),
      ((storage.foldername(name))[1])::uuid,
      ARRAY['org_admin', 'event_coordinator']
    )
  );

CREATE POLICY "org_update_assets" ON storage.objects
  FOR UPDATE USING (
    bucket_id IN ('organization-assets', 'event-assets')
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.has_org_role(
      auth.uid(),
      ((storage.foldername(name))[1])::uuid,
      ARRAY['org_admin', 'event_coordinator']
    )
  );

CREATE POLICY "org_delete_assets" ON storage.objects
  FOR DELETE USING (
    bucket_id IN ('organization-assets', 'event-assets')
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.has_org_role(
      auth.uid(),
      ((storage.foldername(name))[1])::uuid,
      ARRAY['org_admin', 'event_coordinator']
    )
  );
