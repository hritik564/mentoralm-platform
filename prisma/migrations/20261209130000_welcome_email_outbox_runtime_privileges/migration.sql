DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = 'mentoralm_runtime'
  ) THEN
    EXECUTE 'REVOKE DELETE ON TABLE "WelcomeEmailOutbox" FROM mentoralm_runtime';
  END IF;
END
$$;
