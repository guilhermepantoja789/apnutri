# Estratégia de Base Nutricional Evolutiva & Viabilidade de Custo (Gemini) — APN-16

## 1. Problema Original (Calorias Zeradas)
Anteriormente, o fluxo de análise de foto de refeição (`POST /api/diary/analyze-photo` e webhook WhatsApp):
1. Solicitava ao Gemini apenas `{ name, searchTerm, estimatedGrams, confidence, notes }`, sem estimativa nutricional.
2. Consultava `searchFoods({ query: item.searchTerm || item.name, limit: 1 })`.
3. Quando o termo não batia com a sintaxe exata da tabela TACO/IBGE (ex.: `"peito de frango grelhado"` vs `"Frango, peito, sem pele, grelhado"` ou preparações/receitas regionais), salvava `energyKcal = 0`, `proteinG = 0`, `carbsG = 0`, `fatG = 0`, `fiberG = 0`.

## 2. Arquitetura Grounded + Base Evolutiva (4 Camadas)

1. **Chamada Única Multimodal (Single-Shot JSON):**
   - Na mesma requisição ao Gemini (`gemini-2.5-flash`), cada item detectado retorna `searchTerm`, `alternateSearchTerms` (1–2 termos curtos), `category` e `estimatedPer100g` (`energyKcal`, `proteinG`, `carbsG`, `fatG`, `fiberG`).
   - Salvaguarda determinística de Atwater (`4*P + 4*C + 9*G`): se `energyKcal` vier `0` com macros positivos, a energia é derivada automaticamente, impedindo calorias zeradas.
2. **Matching Multiestágio com Proteção contra Falsos Positivos:**
   - Tenta `searchTerm`, `alternateSearchTerms`, `name` e versão sem stopwords portuguesas (`de`, `da`, `com`, `ao`, etc.).
   - `searchFoods` agora inclui fallback tokenizado por cobertura de termos quando o trigram exato não encontra resultados.
   - `scoreFoodMatchRelevance` exige relevância mínima (`>= 0.55`), evitando associar `"bolo de cenoura"` a `"cenoura crua"`.
   - Alimentos oficiais/verificados (`TACO`, `IBGE`, `CUSTOM`, `OFF`, `USDA` ou `AI_ESTIMATED` aprovado) sempre prevalecem.
3. **Evolução Automática da Base (`FoodSource.AI_ESTIMATED`):**
   - Quando um prato/alimento não existe na base oficial, o sistema cria ou atualiza um registro `Food` com `source = AI_ESTIMATED`, `verified = false`, `priority = 20`, `aiUsageCount`, medidas caseiras e aliases.
   - Novas ocorrências do mesmo item refinam os macros por média móvel (peso limitado para manter responsividade), **nunca** sobrescrevendo itens já verificados por nutricionista (`verified = true`).
4. **Ciclo de Feedback do Usuário & Curadoria Clínica:**
   - **Paciente (`PATCH /api/diary`):** pode confirmar, ajustar gramas/calorias (refinando a média móvel de itens `AI_ESTIMATED` não verificados com peso humano `2x`) ou remapear para um alimento oficial (criando automaticamente um `FoodAlias` que melhora o matching para todos os pacientes).
   - **Nutricionista (`/admin/alimentos`):** filtra itens `AI_ESTIMATED`, revisa e aprova em 1 clique (`verified = true`, `priority = 90`), promovendo-os à base confiável da clínica.

## 3. Viabilidade de Custo (Gemini 2.5 Flash em Produção)

| Alavanca de Custo | Decisão Técnica | Impacto |
| :--- | :--- | :--- |
| **Zero chamadas extras de IA** | `estimatedPer100g` + `alternateSearchTerms` retornam na mesma chamada JSON da visão | +0 round-trips; ~30 tokens extras/item (~US\$ 0,0003/foto) |
| **Otimização de imagem** | `optimizeImageForAiVision`: strip EXIF + resize `<= 1024px` + JPEG q80 | Reduz payload e tokens de entrada de visão sem perder nitidez |
| **DB-First + Cache Redis** | `searchFoods` cacheado em Redis (5 min) + aprendizado de `FoodAlias` | Reduz necessidade de re-análise e garante consistência clínica |
| **Cota diária por paciente (APN-18)** | Limite diário configurável (`AI_PLATE_DAILY_LIMIT`, padrão 5/dia) persistido em `AiUsageLog` | Custo previsível (~US\$ 0,03–0,06/paciente/mês no pior caso com Gemini 2.5 Flash) |
