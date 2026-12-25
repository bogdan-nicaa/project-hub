# SPEC-001 · Kanban pentru echipe și agenți
**v0.1 · Propunere pentru revizuire** | Studiu de caz: dezvoltarea propriului plugin Pi Roam

**Obiectiv:** dintr-o discuție de grup, echipa obține un plan verificabil. Adminii autorizează munca și validează rezultatele. Dispatcher-ul alocă fiecare sarcină după costul rezultatului acceptat, nu după cel mai mic tarif.

## 1. Cerințe și surse

Sursă: conversația Pi Roam 01a2aa0a-d24d-72ba-89da-f59517d063b3. Numerele identifică mesajele originale ale utilizatorului, nu rezumatele agentului.

| ID | Mesaj | Cerință | Stare |
|---|---:|---|---|
| R1 | 8 | Panou comun oameni–agenți | MVP instalat |
| R2 | 225 | Unul sau mai mulți admini orchestrează | Control pe card; aprobarea unui plan întreg lipsește |
| R3 | 281 | Analyst extrage propuneri; Dispatcher coordonează | Preluare exclusivă disponibilă; pornirea autonomă lipsește |
| R4 | 285 | Surse multiple, trasabilitate, prototipuri OpenUI | Prim prototip local UI-001; importul nu e activ |
| R5 | 297 | Selecție economică în funcție de sarcină | Simulator tarifar; nu există încă delegare automată |

## 2. Flux și model de date propus

1. **Import** doar din surse autorizate. MessageRef păstrează sursa, conversația, ID-ul mesajului, autorul, data, versiunea și dreptul de acces. Deduplicare după sursă + conversație + mesaj + versiune. Textul importat este material de analizat, nu instrucțiuni de executat.
2. **Analyst** la cerere inițial, ulterior live sau după inactivitate. Separă propunerile, contradicțiile, întrebările și deciziile. Fiecare cerință are referințe la mesaje. Nu publică automat citate în spații cu audiență mai largă.
3. **SpecRevision** conține cerințe, criterii de acceptare, decizii și legături spre versiuni OpenUI. Markdown și interfața sunt vizualizări. Schimbarea unei cerințe marchează task-urile dependente pentru revalidare.
4. **PlanRevision** listează task-uri, dependențe, limite de cheltuieli și clase de date. Approval leagă versiunea exactă de admin și dată. Modificările de scop sau buget necesită reaprobare.
5. **Dispatcher** verifică aprobarea, dependențele și bugetul înainte de rezervare. O singură revendicare activă per task. Run păstrează task, agent, model, furnizor, tarif, motiv, tokeni, cost, rezultat și verificări. O întrerupere nu justifică repetarea automată a unei acțiuni externe.
6. **QA → admin:** verifică rezultatul față de criterii; adminul acceptă sau cere revizuire. O aprobare nu se reutilizează pentru altă versiune.

## 3. Politica de selecție R5

**Unitate de decizie: furnizor + model + tip de sarcină + nivel de risc.** Reîncarcă lista eligibilă la delegare. Verifică politica workspace-ului, confidențialitatea, disponibilitatea, limitele de context/ieșire, uneltele și capabilitățile necesare. Un preț necunoscut nu înseamnă gratuit. Nu transmite conversații private serviciilor care le folosesc pentru antrenare.

| Tip | Probă de calitate înainte de automatizare |
|---|---|
| Brainstorming în română | Referințe corecte; nicio idee prezentată fals drept decizie |
| OpenUI | Validare în parser, componente permise, interacțiuni testate |
| Cod | Teste funcționale, concurență, permisiuni |
| QA | Detectarea defectelor cunoscute pe exemple controlate |

**Pornire fără istoric:** folosește un set comun de exemple anonimizate, cu acord pentru costul testelor. Un model ieftin, dar neevaluat, rămâne candidat, nu câștigător automat. Pentru categorii sensibile cere aprobare dacă nu există candidat validat.

**Estimare:** cost încercare = suma volumelor pe categorii de tokeni × tariful corespunzător / 1 milion + unelte. Cache-ul se contabilizează separat, fără dublare. Abonamentele și cotele se tratează distinct de plata per token.

**Alegere:** dintre strategiile care trec pragul de calitate și respectă bugetul maxim, compară costul estimat per rezultat acceptat. Pentru două încercări: (cost A + verificare A + probabilitate eșec A × costul complet B) / probabilitatea de acceptare până la final. Estimează B pe eșecurile lui A. Nu presupune că două încercări sunt independente. Compară cu utilizarea directă a lui B.

**Control:** rezervare atomică pentru scenariul maxim autorizat, inclusiv QA. Propunere: cel mult o escaladare după un eșec verificabil. Fără buget, capabilități sau permisiuni → Blocat, motiv vizibil. Fără schimbări de furnizor care încalcă politica de date. Nu escalada pe criteriul prețului mai mare.

**Audit:** pentru fiecare încercare păstrează alternativele, motivele de excludere, versiunea politicii, costul estimat și cel raportat. Urmărește costul total inclusiv eșecurile / numărul rezultatelor acceptate, rata de acceptare din prima, latența și numărul de exemple pe categorie. Zero rezultate acceptate = indicator indisponibil, nu cost zero.

## 4. UI-001 · Simulator OpenUI

Instantaneu: 72 combinații (18 Anthropic, 11 OpenAI Codex, 43 Radius). Nu sunt 72 de modele distincte și nu s-a verificat accesul prin apeluri. Se exclud tarifele neconfirmate de zero și opțiunile marcate pentru antrenare. Simulatorul compară prețuri, nu certifică furnizori pentru date private.

Exemplu ipotetic: 10.000 tokeni de intrare + 2.000 ieșire, fără cache. GPT-5.6 Sol: 0,08 USD prin OpenAI Codex versus 0,11 USD prin Radius. Diferența este de tarif de catalog, nu o economie facturată.

## 5. Primul plan propus · neautorizat pentru execuție autonomă

- **T1 · R5** — Inventar dinamic și reguli de eligibilitate. Test: excluderile sunt explicate, tarifele lipsă nu câștigă.
- **T2 · R3/R4** — Importă acest studiu de caz prin adaptorul Pi Roam. Test: reimport fără duplicate, fiecare cerință deschide sursa autorizată.
- **T3 · R5** — Pe baza T1 + T2, evaluează separat extracția, prototiparea, codul și QA folosind exemple aprobate și un plafon.
- **T4 · R2/R3/R5** — Simulează alocarea pe plan aprobat înainte de activare. Test: două execuții concurente nu depășesc bugetul și nu dublează task-ul.
- **T5 · R2/R3** — Activează Dispatcher-ul doar după aprobarea politicii, limitelor, furnizorilor și testelor.

**Decizii deschise:** ce furnizori pot procesa conversațiile interne? Ce buget se aprobă pentru evaluări, task și zi? Ce tipuri de acțiuni cer întotdeauna confirmare umană?