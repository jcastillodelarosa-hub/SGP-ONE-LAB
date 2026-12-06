-- Restore only the expected pre-guard definitions; stop if unrelated changes exist.
DO $rollback$
DECLARE
  entrada record;
  definicion text;
  restaurada text;
  guard_line text;
BEGIN
  FOR entrada IN SELECT * FROM (VALUES
    ('public.sgp_aplicar_nc_aluminio(text,text,jsonb)', '96a9c3bb6c06f23667ce77841aec0410', 'aluminio'),
    ('public.sgp_aplicar_nc_vidrio(text,text,jsonb)', 'e5bf19e4d9c4e7f2dc2d03bcdfeb40ac', 'vidrio'),
    ('public.sgp_previsualizar_nc_aluminio(text,jsonb)', '4f8ac0d633d68848aa41cef9e4df0b43', 'aluminio'),
    ('public.sgp_previsualizar_nc_vidrio(text,jsonb)', 'e94945981d097d2f60de9c2eaf535c56', 'vidrio'),
    ('public.sgp_previsualizar_nuevas_nc_aluminio(text,jsonb)', 'fd19e7a0ce07aa25517a7f240f5b2ed7', 'aluminio')
  ) AS esperadas(firma, huella, tipo) LOOP
    definicion := pg_get_functiondef(to_regprocedure(entrada.firma));
    guard_line := format(' PERFORM public.sgp_validar_tipo_carga_nc(p_datos,%L);',entrada.tipo);
    restaurada := replace(definicion,guard_line,'');
    IF restaurada IS NOT DISTINCT FROM definicion OR md5(restaurada) IS DISTINCT FROM entrada.huella THEN
      RAISE EXCEPTION 'Cambió el contrato de %, no se revierte.', entrada.firma;
    END IF;
    EXECUTE restaurada;
  END LOOP;
END
$rollback$;
DROP FUNCTION public.sgp_validar_tipo_carga_nc(jsonb,text);
