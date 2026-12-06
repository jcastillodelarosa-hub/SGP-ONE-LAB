-- Reject mixed or misrouted NC before previewing or writing a lot.
CREATE FUNCTION public.sgp_validar_tipo_carga_nc(p_datos jsonb, p_tipo text)
RETURNS void
LANGUAGE plpgsql
SET search_path TO pg_catalog
AS $guard$
DECLARE
  fila jsonb;
  posicion bigint;
  esperado text;
  valido boolean;
BEGIN
  esperado := CASE p_tipo WHEN 'aluminio' THEN 'Aluminio' WHEN 'vidrio' THEN 'Vidrio' END;
  IF esperado IS NULL THEN RAISE EXCEPTION 'Tipo de NC no admitido.' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_datos) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'La carga de NC de % debe contener filas del Excel.', esperado USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(p_datos)=0 THEN
    RAISE EXCEPTION 'El archivo no contiene consecutivos de NC de %.', esperado USING ERRCODE='22023';
  END IF;
  FOR fila,posicion IN SELECT j.value,j.ordinality FROM jsonb_array_elements(p_datos) WITH ORDINALITY j LOOP
    IF p_tipo='vidrio' THEN
      valido := NOT (fila ?| ARRAY['estado','referencia','perfil_mm','no_cortes'])
        AND upper(btrim(fila->>'estado_nc')) IN ('ABIERTA','CERRADA')
        AND coalesce(nullif(btrim(fila->>'orden'),''),nullif(btrim(fila->>'oves'),''),nullif(btrim(fila->>'orden_sap'),'')) IS NOT NULL;
    ELSE
      valido := NOT (fila ?| ARRAY['estado_nc','orden_sap','fecha_generacion_nc'])
        AND upper(btrim(fila->>'estado')) IN ('SIN AUDITAR','CONSULTADA','FINALIZADA')
        AND coalesce(nullif(btrim(fila->>'referencia'),''),nullif(btrim(fila->>'reserva'),''),nullif(btrim(fila->>'produccion'),'')) IS NOT NULL;
    END IF;
    IF jsonb_typeof(fila) IS DISTINCT FROM 'object' OR coalesce(btrim(fila->>'consecutivo'),'')='' OR valido IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'La fila % del archivo no corresponde a NC de % o está incompleta. Usa el reporte correcto; no se aplicó la carga.', posicion, esperado USING ERRCODE='22023';
    END IF;
  END LOOP;
END
$guard$;

REVOKE ALL ON FUNCTION public.sgp_validar_tipo_carga_nc(jsonb,text) FROM PUBLIC, anon, authenticated, service_role;

-- Leave the original routines, grants and session checks intact. Refuse changes on drift.
DO $install$
DECLARE
  entrada record;
  definicion text;
  ancla constant text := 'sgp_validar_sesion_rol(p_token,array[''ADMINISTRADOR'',''COORDINADOR'']);';
BEGIN
  FOR entrada IN SELECT * FROM (VALUES
    ('public.sgp_aplicar_nc_aluminio(text,text,jsonb)', '96a9c3bb6c06f23667ce77841aec0410', 'aluminio'),
    ('public.sgp_aplicar_nc_vidrio(text,text,jsonb)', 'e5bf19e4d9c4e7f2dc2d03bcdfeb40ac', 'vidrio'),
    ('public.sgp_previsualizar_nc_aluminio(text,jsonb)', '4f8ac0d633d68848aa41cef9e4df0b43', 'aluminio'),
    ('public.sgp_previsualizar_nc_vidrio(text,jsonb)', 'e94945981d097d2f60de9c2eaf535c56', 'vidrio'),
    ('public.sgp_previsualizar_nuevas_nc_aluminio(text,jsonb)', 'fd19e7a0ce07aa25517a7f240f5b2ed7', 'aluminio')
  ) AS esperadas(firma, huella, tipo) LOOP
    definicion := pg_get_functiondef(to_regprocedure(entrada.firma));
    IF md5(definicion) IS DISTINCT FROM entrada.huella OR
       length(definicion)-length(replace(definicion,ancla,'')) IS DISTINCT FROM length(ancla) THEN
      RAISE EXCEPTION 'Cambió el contrato de %, no se instala el guardado.', entrada.firma;
    END IF;
    EXECUTE replace(definicion,ancla,ancla||format(' PERFORM public.sgp_validar_tipo_carga_nc(p_datos,%L);',entrada.tipo));
  END LOOP;
END
$install$;
