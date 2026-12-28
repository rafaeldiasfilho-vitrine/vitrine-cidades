# Canal de contato sobre dados pessoais

O endereço não fica no repositório. `data/release_contact_config.js` vai vazio, e a tela de privacidade diz que o canal não está configurado.

## Montar a versão com o canal

    VITRINE_CONTACT_EMAIL=<endereço> node tools/release_contact.js --saida <pasta nova>

A pasta nova é a que se publica. Ela já sai com o carimbo de versão refeito.

## Limites

- Um `mailto:` publicado fica visível para qualquer pessoa que abra o app.
- O GitHub Pages deste projeto publica a partir de um ramo e não roda esta montagem sozinho. Se a pasta montada for
  commitada no repositório público, o endereço entra no histórico. Para isso não acontecer: usar um endereço público
  próprio do app (preferido) ou publicar a pasta montada sem commit (exige mudar a forma de publicar, não feito).
- Antes de publicar, abra a tela de privacidade da pasta montada e confira o link.
