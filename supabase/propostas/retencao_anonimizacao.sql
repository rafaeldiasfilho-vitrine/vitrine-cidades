-- PROPOSTA, NÃO APLICADA. Falta revisão de LGPD e a política (inclusive o prazo), que o Rafael ainda não definiu.
-- Excluir a conta deixa o pedido no histórico da loja, sem nome, endereço, referência, horário pedido e observações.
-- Ficam: código, loja, itens, valores, forma de pagamento informada, estados e horas. Ainda são dados pseudônimos.
-- Atenção: excluir a conta com pedido aberto de entrega tira o endereço da loja; decidir se antes é preciso encerrar.
drop trigger conta_apagada on private.pedido_donos; -- o pedido deixa de ser apagado junto com a conta

create function private.anonimizar_pedido() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.pedidos set cliente_nome = '(conta excluída)', endereco = '', referencia = '', observacao = '', quando = ''
    where id = old.pedido_id;
  update public.pedido_itens set observacao = '' where pedido_id = old.pedido_id;
  return null;
end $$;
revoke execute on function private.anonimizar_pedido() from public, anon, authenticated;
create trigger anonimizar_sem_cliente after delete on private.pedido_donos
  for each row execute function private.anonimizar_pedido();
