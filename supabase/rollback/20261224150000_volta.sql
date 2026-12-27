-- Volta do cadastro: tira o envio e a leitura pública, sem apagar nada. Os controles de vínculo FICAM
-- (afrouxá-los devolveria acesso a quem foi revogado). Rascunhos e perfis ficam guardados para revisão.
-- Nomes e horários já copiados para public.lojas por uma aprovação precisam ser conferidos à mão.
begin;
revoke execute on function public.cadastro(uuid,text,jsonb,uuid,int), private.cadastro(uuid,text,jsonb,uuid,int) from authenticated;
revoke select(loja_id,nome,categoria,complemento,perfil) on public.perfis_aprovados from anon, authenticated;
drop policy if exists do_vinculo on public.lojas;
commit;
