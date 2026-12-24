BEGIN;
CREATE TABLE public.arena_rooms_v1 (id uuid PRIMARY KEY,revision bigint NOT NULL DEFAULT 1,doc jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.arena_rooms_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.arena_rooms_v1 FROM PUBLIC,anon,authenticated;
CREATE POLICY arena_server ON public.arena_rooms_v1 FOR ALL TO anon USING (encode(sha256(convert_to(current_setting('request.headers',true)::json->>'x-arena-workspace','UTF8')),'hex')='__FINGERPRINT__');
GRANT SELECT,INSERT,UPDATE ON public.arena_rooms_v1 TO anon;
NOTIFY pgrst,'reload schema';
COMMIT;
