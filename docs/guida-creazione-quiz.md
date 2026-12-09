# Guida creazione quiz — Recuperiamo

Questo documento serve a due scopi:
- **Per un essere umano:** segui le regole e il template JSON per creare un quiz manualmente e importarlo nella piattaforma.
- **Per Claude (AI):** leggi questa guida come specifica e genera il JSON del quiz rispettando esattamente i vincoli indicati.

---

## Flusso di creazione

```
0. Chiedi argomento, classe/livello e materia se non già forniti, e attendi la risposta
1. Scegli la lezione di riferimento
2. Valuta l'ampiezza dell'argomento e stabilisci quante domande generare (vedi tabella sotto)
3. Scrivi le domande seguendo le regole per ogni tipo
4. Produci il JSON rispettando esattamente lo schema
5. Importa il JSON nella piattaforma: tab Quiz → Importa JSON
```

---

## Distribuzione consigliata

| Tipo | Minimo | Standard |
|---|---|---|
| Scelta multipla (`mcq`) | 2 | 4 |
| Vero / Falso (`vero_falso`) | 1 | 3 |
| Completamento (`completamento`) | 1 | 2 |
| Testo libero (`testo_libero`) | 0 | 1 |
| **Totale** | **4** | **10** |

**Non c'è un tetto massimo al numero di domande.** I valori "Minimo" sono vincolanti (vedi fasce di ampiezza più sotto), "Standard" è solo un riferimento per il caso medio. Se l'argomento è ampio, il quiz può avere anche molte più di 10-14 domande: meglio un quiz completo che uno artificialmente accorciato.

**Regola:** per ogni domanda a correzione manuale (`completamento` + `testo_libero`) includere almeno 3 domande a correzione automatica (`mcq` + `vero_falso`).

**Regola:** un quiz non è mai composto da un solo tipo di domanda. Anche nella versione più corta possibile, includi sempre almeno i minimi di `vero_falso`, `mcq` e `completamento` indicati in tabella (il `testo_libero` resta l'unico tipo facoltativo, minimo 0).

**Ordine consigliato delle domande nel JSON:** prima `vero_falso`, poi `mcq`, poi `completamento`, infine `testo_libero`.

---

## Titolo

Formato obbligatorio:

```
[Materia] — [Argomento]
```

Esempi validi:
- `Matematica — Equazioni di 2° grado`
- `Fisica — Dinamica`
- `Italiano — Analisi del periodo`

---

## Schema JSON (obbligatorio)

```json
{
  "titolo": "string — formato: [Materia] — [Argomento]",
  "domande": [
    {
      "tipo": "mcq | vero_falso | completamento | testo_libero",
      "testo": "string — testo della domanda",
      "figura": {
        "svg": "<svg viewBox=\"0 0 300 200\">...</svg>",
        "alt": "Descrizione testuale della figura"
      },
      "opzioni": ["string", "..."],
      "rispostaCorretta": "string",
      "rispostaAttesa": "string",
      "peso": 1,
      "griglia": {
        "completo": "string — criterio per risposta completa",
        "incompleto": "string — criterio per risposta incompleta",
        "parziale": "string — criterio per risposta parziale",
        "insufficiente": "string — criterio per risposta insufficiente"
      }
    }
  ]
}
```

> `peso` e `griglia` sono campi **esclusivi di `testo_libero`** e facoltativi — non includerli per altri tipi.

### Modalità esercitazione
- Imposta il campo radice `"modalita": "esercitazione"` per mostrare, domanda per domanda, il pulsante **Rivela la risposta** dopo che lo studente ha inserito un tentativo.
- Ogni domanda deve avere `rispostaAttesa`: è la spiegazione teorica o lo svolgimento completo mostrato allo studente.
- La modalità viene salvata insieme al JSON delle domande già usato dal quiz, senza richiedere una colonna dedicata. Le risposte restano come bozza nel browser e non producono un tentativo, un voto o una correzione docente. Senza il campo `modalita`, il quiz mantiene la modalità test.

### Notazione matematica nel testo della domanda
- Per vettori, radici e indici usa `\vec{F}`, `\sqrt{x+1}`, `F_{tot}` e `x^{2}`. I comandi possono essere annidati, ad esempio `\sqrt{a+\sqrt{b}}`.
- Nel JSON raddoppia i backslash: `"testo": "Calcola \\vec{F}_{tot} e \\sqrt{x+1}."`.
- Il contenuto viene reso come HTML senza interpretare tag HTML inseriti nel testo.

### Campo `figura` *(facoltativo, per tutti i tipi)*
- Deve essere un oggetto con `svg` (codice SVG inline) e `alt` (descrizione testuale non vuota).
- La figura viene mostrata sopra il testo della domanda; il contenuto SVG viene caricato come immagine, non inserito direttamente nel DOM.
- Esempio:
  ```json
  "figura": {
    "svg": "<svg viewBox=\"0 0 300 200\"><path d=\"M20 180 L150 20 L280 180 Z\" fill=\"none\" stroke=\"black\"/><text x=\"145\" y=\"18\">A</text></svg>",
    "alt": "Triangolo con vertice A in alto"
  }
  ```

### Tabella riepilogativa — campi ammessi per tipo

| Campo | `mcq` | `vero_falso` | `completamento` | `testo_libero` |
|---|---|---|---|---|
| `figura` | facoltativo | facoltativo | facoltativo | facoltativo |
| `opzioni` | ✅ obbligatorio | ❌ | ❌ | ❌ |
| `rispostaCorretta` | ✅ obbligatorio | ✅ obbligatorio | ❌ | ❌ |
| `rispostaAttesa` | ✅ obbligatorio (concisa) | ✅ obbligatorio (concisa) | ✅ obbligatorio | ✅ obbligatorio |
| `peso` | ❌ | ❌ | ❌ | facoltativo |
| `griglia` | ❌ | ❌ | ❌ | facoltativo |

**Ogni ❌ è un divieto assoluto, senza eccezioni.** In particolare: `peso` e `griglia` non vanno mai inseriti in domande `mcq`, `vero_falso` o `completamento`, nemmeno se sembrano "utili" per quella domanda specifica — sono pensati solo per la correzione manuale delle domande aperte più articolate.

### Campo `opzioni`
- **Obbligatorio** solo per `mcq`
- **Non includere** per `vero_falso`, `completamento`, `testo_libero`

### Campo `rispostaCorretta`
- `mcq` → deve essere **identica** a una delle stringhe in `opzioni`
- `vero_falso` → deve essere esattamente `"vero"` oppure `"falso"` (minuscolo)
- `completamento` → **non includere** il campo (la correzione è manuale, a cura del docente)
- `testo_libero` → **non includere** il campo (la correzione è manuale)

### Campo `rispostaAttesa`
- **Obbligatorio per tutti i tipi**: `mcq`, `vero_falso`, `completamento`, `testo_libero`
- È un testo di riferimento a uso del docente in fase di correzione manuale — **non** viene usata dalla piattaforma per correggere automaticamente (a differenza di `rispostaCorretta`); per `mcq` e `vero_falso` compare solo in caso di risposta errata dello studente, ma questo è un comportamento gestito dalla piattaforma e non cambia nulla nella generazione del JSON
- Per `mcq`: **una sola frase concisa** che spiega perché l'opzione corretta è quella giusta (non serve motivare perché i distrattori sono sbagliati)
- Per `vero_falso`: **una sola frase concisa** che spiega perché l'affermazione è vera o falsa (non una spiegazione articolata, non è una domanda aperta)
- Per `completamento`: la risposta di riferimento sintetica
- Per `testo_libero`: un testo di riferimento completo — la risposta ideale (livello "Completo") o i punti essenziali che devono comparire
- Se si accettano formulazioni alternative, indicarlo qui (es. "F=ma (accettato anche 'forza = massa per accelerazione')")

### Campo `peso` *(facoltativo, solo `testo_libero`)*
- Intero da **1 a 10** (default: 1 se omesso)
- Permette di assegnare più peso alle domande aperte più complesse nel calcolo del punteggio finale
- Esempio: una domanda che chiede di descrivere 8 passaggi di un processo vale `"peso": 4`, mentre una domanda di spiegazione semplice vale `"peso": 1`
- La piattaforma usa `peso` per ponderare il contributo di ogni domanda aperta al punteggio: una domanda con `peso: 3` vale tre volte una con `peso: 1`

### Campo `griglia` *(facoltativo, solo `testo_libero`)*
- Oggetto con una o più delle quattro chiavi: `"completo"`, `"incompleto"`, `"parziale"`, `"insufficiente"`
- Il valore di ogni chiave è una stringa che descrive i **criteri specifici** per quel livello di valutazione
- Se omesso, il docente usa i criteri universali predefiniti della piattaforma
- Includere `griglia` quando i criteri cambiano a seconda della domanda (es. "Completo: elenca tutti e 6 i passaggi", "Parziale: almeno 3 passaggi corretti")
- Non è necessario includere tutte e quattro le chiavi: si possono specificare solo i livelli per cui si vogliono criteri personalizzati

**Livelli della griglia di valutazione (fissi nella piattaforma):**

| Livello | Punteggio | Criterio universale |
|---|---|---|
| `completo` | 100% del peso | Risposta esaustiva, corretta e ben strutturata |
| `incompleto` | 70% del peso | Corretta ma manca qualcosa (passaggio, esempio, approfondimento) |
| `parziale` | 35% del peso | Parzialmente corretta o con lacune significative |
| `insufficiente` | 0% del peso | Assente, errata o non pertinente |

---

## Regole per tipo di domanda

### `mcq` — Scelta multipla
- Minimo 2 opzioni, consigliato 4, massimo 6
- Una sola risposta corretta
- I distrattori devono essere plausibili, non inventati
- Non usare "tutte le precedenti" o "nessuna delle precedenti"
- Variare la posizione della risposta corretta tra le opzioni
- Aggiungere sempre `rispostaAttesa` con una sola frase concisa che spiega perché l'opzione corretta è quella giusta

### `vero_falso`
- Solo per affermazioni univoche e non ambigue
- Evitare doppia negazione ("Non è vero che non...")
- Alternare Vero e Falso — non mettere più di 3 dello stesso tipo consecutivi
- Aggiungere sempre `rispostaAttesa` con una sola frase concisa che spiega perché l'affermazione è vera o falsa

### `completamento`
- Il testo deve contenere il contesto completo, non solo la lacuna
- Preferire risposte di 1–3 parole
- Non aggiungere `rispostaCorretta` — la correzione è manuale, a cura del docente (come `testo_libero`)
- Aggiungere sempre `rispostaAttesa` con la risposta di riferimento, utile al docente in fase di correzione — non è usata per correggere automaticamente

### `testo_libero`
- Usare per ragionamento e argomentazione, non per memoria semplice
- Non aggiungere `rispostaCorretta` — la correzione avviene manualmente nella piattaforma
- **Aggiungere sempre `rispostaAttesa`** con la risposta ideale completa o i punti chiave che devono comparire — il docente la vede durante la correzione accanto alla griglia, è fondamentale per valutare in modo coerente
- **Peso:** usare il campo `peso` (intero 1–10) quando la domanda è più articolata e deve incidere di più sul voto finale. Una domanda complessa che richiede 5-6 elementi vale `"peso": 3`; una semplice 1-2 frasi vale `"peso": 1`. Se non specificato, vale 1.
- **Griglia di valutazione:** aggiungere il campo `griglia` (facoltativo) con criteri personalizzati per livello, quando i criteri standard non bastano — es. "Completo: descrive tutti e 6 i passaggi della fotosintesi". Se omesso, il docente usa i criteri universali.
- **Risposta su foglio fisico + foto:** la piattaforma permette allo studente di rispondere su un foglio fisico, fotografarlo e caricare l'immagine nel form (funzione disponibile per le domande `testo_libero`). Usa questa modalità quando l'argomento richiede una rappresentazione grafica o spaziale che sarebbe innaturale o poco chiara da descrivere solo a parole — es. strutture di Lewis, geometrie/modelli VSEPR, diagrammi di corpo libero, grafici, mappe concettuali, costruzioni geometriche, schemi di circuiti. In questi casi la domanda deve dirlo esplicitamente, con una frase del tipo: *"Disegna [cosa] su un foglio, poi fotografalo e carica l'immagine nel form."* Non usare questa modalità per domande a cui si può rispondere altrettanto bene in testo (non è un modo per essere pigri nella formulazione).

---

## Notazione scientifica e formule

Il testo delle domande è una stringa JSON semplice: **non supporta HTML, LaTeX, MathJax, KaTeX o markdown**. Qualsiasi notazione matematica con `$...$`, `\(...\)`, `^`, `_` o numeri/lettere in linea (es. `$m_l$`, `sp3`, `H2O`, `x^2`) viene mostrata letteralmente sullo schermo — i simboli LaTeX non vengono interpretati. Usa **esclusivamente caratteri Unicode** per apici, pedici e simboli, in ogni campo `testo`, `opzioni` e `rispostaAttesa`, per qualunque tipo di domanda.

- **Apici** (esponenti, orbitali ibridi, potenze, cariche): `⁰ ¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ⁺ ⁻`
  Corretto: `sp³` — Sbagliato: `sp3` o `sp^3`
  Corretto: `x²` — Sbagliato: `x^2` o `x²` in LaTeX
  Corretto: `10⁻⁵` — Sbagliato: `10^-5` o `$10^{-5}$`
- **Pedici cifre** (indici di formule chimiche): `₀ ₁ ₂ ₃ ₄ ₅ ₆ ₇ ₈ ₉`
  Corretto: `H₂O` — Sbagliato: `H2O` o `H_2O` o `$H_2O$`
  Corretto: `C₆H₁₂O₆` — Sbagliato: `C6H12O6`
- **Pedici lettere** (numeri quantici, costanti con indice letterale): `ₐ ₑ ₒ ₓ ₕ ₖ ₗ ₘ ₙ ₚ ₛ ₜ`
  Corretto: `mₗ` (numero quantico magnetico) — Sbagliato: `m_l` o `$m_l$`
  Corretto: `mₛ` (numero quantico di spin) — Sbagliato: `m_s` o `$m_s$`
  Corretto: `nₑ` (densità elettroni) — Sbagliato: `n_e` o `$n_e$`
- **Simboli utili**: `→ ⇌ ° Å Δ π ± √ ≈ ≤ ≥`

**Regola assoluta:** se vedi che stai scrivendo `$`, `\`, `^` o `_` in un campo JSON, fermati — stai usando LaTeX, che non funziona. Sostituisci con il carattere Unicode equivalente dalla lista sopra.

Se per un caso specifico non esiste un carattere Unicode adeguato, scrivi la notazione nel modo più leggibile possibile e, se può generare ambiguità, chiarisci tra parentesi (es. "espresso in cm elevato alla meno uno").

---

## Esempio completo (10 domande standard)

```json
{
  "titolo": "Matematica — Equazioni di 2° grado",
  "domande": [
    {
      "tipo": "vero_falso",
      "testo": "Un'equazione di 2° grado ha sempre due soluzioni reali distinte.",
      "rispostaCorretta": "falso",
      "rispostaAttesa": "Falso: dipende dal discriminante. Se Δ<0 non ci sono soluzioni reali, se Δ=0 la soluzione è una sola (doppia)."
    },
    {
      "tipo": "vero_falso",
      "testo": "Se il discriminante è zero, l'equazione ha due soluzioni coincidenti.",
      "rispostaCorretta": "vero",
      "rispostaAttesa": "Vero: quando Δ=0 la formula quadratica dà un'unica soluzione, detta radice doppia."
    },
    {
      "tipo": "vero_falso",
      "testo": "La formula quadratica si applica solo alle equazioni con coefficiente a = 1.",
      "rispostaCorretta": "falso",
      "rispostaAttesa": "Falso: la formula quadratica vale per qualsiasi a ≠ 0, non solo per a = 1."
    },
    {
      "tipo": "mcq",
      "testo": "Qual è il discriminante dell'equazione x² - 5x + 6 = 0?",
      "opzioni": ["1", "25", "49", "11"],
      "rispostaCorretta": "1",
      "rispostaAttesa": "Δ = b² - 4ac = (-5)² - 4·1·6 = 25 - 24 = 1."
    },
    {
      "tipo": "mcq",
      "testo": "Quante soluzioni reali ha un'equazione con discriminante negativo?",
      "opzioni": ["Nessuna", "Una", "Due distinte", "Infinite"],
      "rispostaCorretta": "Nessuna",
      "rispostaAttesa": "Con Δ < 0 la radice quadrata del discriminante non è un numero reale, quindi non esistono soluzioni reali."
    },
    {
      "tipo": "mcq",
      "testo": "Quale delle seguenti è la formula quadratica corretta?",
      "opzioni": [
        "x = (-b ± √Δ) / a",
        "x = (-b ± √Δ) / 2a",
        "x = (b ± √Δ) / 2a",
        "x = (-b ± Δ) / 2a"
      ],
      "rispostaCorretta": "x = (-b ± √Δ) / 2a",
      "rispostaAttesa": "È la formula risolutiva standard: il denominatore è 2a e il numeratore contiene -b, non b, sommato o sottratto alla radice del discriminante."
    },
    {
      "tipo": "mcq",
      "testo": "Qual è la somma delle radici di x² - 3x + 2 = 0?",
      "opzioni": ["2", "3", "-3", "1"],
      "rispostaCorretta": "3",
      "rispostaAttesa": "Per le formule di Viète, la somma delle radici è -b/a = -(-3)/1 = 3."
    },
    {
      "tipo": "completamento",
      "testo": "Il discriminante di un'equazione di 2° grado ax² + bx + c = 0 è Δ = b² - ___",
      "rispostaAttesa": "4ac"
    },
    {
      "tipo": "completamento",
      "testo": "Se Δ > 0, l'equazione ha due soluzioni reali e ___",
      "rispostaAttesa": "distinte"
    },
    {
      "tipo": "testo_libero",
      "testo": "Spiega come si determina il numero di soluzioni di un'equazione di 2° grado prima di risolverla, e perché è utile farlo.",
      "rispostaAttesa": "Si calcola il discriminante Δ = b² - 4ac. Se Δ > 0 ci sono due soluzioni reali distinte; se Δ = 0 c'è una soluzione doppia; se Δ < 0 non ci sono soluzioni reali. È utile per anticipare il risultato senza applicare subito la formula quadratica.",
      "peso": 2,
      "griglia": {
        "completo": "Cita il discriminante, spiega i tre casi (Δ>0, Δ=0, Δ<0) e motiva l'utilità",
        "incompleto": "Cita il discriminante e almeno due casi, ma manca la motivazione",
        "parziale": "Menziona il discriminante ma descrive un solo caso o in modo impreciso",
        "insufficiente": "Assente, errato o non pertinente"
      }
    }
  ]
}
```

---

## Istruzioni per Claude (comportamento nel Project)

Quando l'utente chiede di generare un quiz, Claude deve seguire questi passi, in ordine:

1. **Verifica le informazioni essenziali — passaggio obbligatorio, non saltabile.** Servono sempre tre dati: **argomento**, **classe/livello** e **materia**. Se anche uno solo di questi non è stato scritto esplicitamente dall'utente nella conversazione, Claude DEVE fermarsi e chiederlo, anche se pensa di poterlo intuire dal contesto del Project o da conversazioni precedenti. Non generare alcuna domanda finché l'utente non ha risposto.

2. **Controlla che l'argomento sia sufficientemente specifico.** Se l'argomento fornito è troppo ampio per generare domande mirate (es. "Storia", "Grammatica", "Chimica" senza altro), Claude non deve procedere: deve chiedere di restringerlo (unità, capitolo, periodo, autore, formula/teorema specifico...) e attendere la risposta. Un argomento è abbastanza specifico quando permette di scrivere almeno 4-5 domande `mcq` distinte senza uscire dal tema (es. "La Rivoluzione francese", "Le equazioni di 2° grado", "I promessi sposi — capitoli 1-3" sono validi; "Storia" o "Matematica" da soli non lo sono).

3. **Valuta l'ampiezza dell'argomento e stabilisci il numero di domande di conseguenza — non usare sempre lo stesso numero.** Una volta superato il controllo del punto 2, classifica l'argomento in una di queste tre fasce e scegli la lunghezza del quiz coerentemente:
   - **Ristretto** (una singola formula, una singola regola, un evento puntuale, 1-2 sotto-concetti): minimo assoluto **4 domande**, nessun tetto massimo.
   - **Medio** (un capitolo, un'unità didattica, un argomento con 3-5 sotto-concetti collegati — è il caso più frequente): minimo assoluto **8 domande**, target di riferimento 10, nessun tetto massimo.
   - **Ampio** (un intero modulo, più capitoli collegati, un argomento con molti sotto-concetti): minimo assoluto **14 domande**, nessun tetto massimo — se l'argomento ha molti sotto-concetti, il quiz può tranquillamente superare le 20 domande.

   Questi sono minimi assoluti verso il basso: un quiz sotto il minimo della fascia scelta non è accettabile. Non esiste invece un limite massimo: è sempre meglio un quiz un po' più lungo ma che copre davvero l'argomento, piuttosto che uno accorciato artificialmente.

   In ogni fascia, rispetta comunque i minimi per tipo della tabella e la regola che vieta quiz composti da un solo tipo di domanda: un quiz "ristretto" da 4-6 domande deve comunque includere sia `vero_falso` che `mcq` che `completamento`, non solo uno di questi. Se hai dubbi su quale fascia scegliere, dillo esplicitamente all'utente insieme al numero di domande proposto, così può correggerti prima che tu generi il JSON.

4. **Note aggiuntive** (facoltative): focus su un sotto-argomento, cosa evitare, difficoltà desiderata — vanno usate se fornite, ma non richieste attivamente.

5. **Valuta se qualche domanda richiede una rappresentazione grafica.** Per ogni concetto dell'argomento, chiediti se è naturalmente visivo/spaziale (strutture di Lewis, geometrie VSEPR, diagrammi di corpo libero, grafici, mappe concettuali, costruzioni geometriche, schemi...). Se sì, formula quella domanda come `testo_libero` e scrivi esplicitamente nel testo di disegnare la risposta su un foglio, fotografarla e caricarla nel form (vedi regola dedicata in "Regole per tipo di domanda").

6. **Genera il JSON** rispettando esattamente lo schema e le regole di questa guida.

7. **Autoconteggio e controllo campi — ultimo passaggio prima di rispondere.** Conta manualmente quanti elementi ci sono nell'array `domande` che hai appena scritto. Confronta il numero con il minimo assoluto della fascia scelta al punto 3 (4 / 8 / 14). Se il totale è inferiore, **non rispondere ancora**: aggiungi altre domande — rispettando tipo, ordine e regole — finché non raggiungi almeno quel minimo, poi riconta. Poi, **domanda per domanda**, controlla i campi presenti contro la tabella riepilogativa dei campi ammessi per tipo: in particolare verifica che `peso` e `griglia` compaiano solo nelle domande `testo_libero` e in nessun'altra — è l'errore più frequente, controllalo con attenzione. Rimuovi ogni campo non ammesso per quel tipo. Solo dopo questi due controlli, verifica che il JSON sia sintatticamente valido (parentesi, virgole, virgolette).

8. **Crea un file scaricabile, non incollare il JSON in chat.** Genera un file `.json` con il contenuto del quiz (nome file: `quiz-[materia]-[argomento breve].json`, senza spazi, es. `quiz-chimica-legami-di-valenza.json`) e condividilo come allegato. Il messaggio di chat deve restare breve (una riga di conferma tipo "Quiz pronto, X domande"): il JSON non va mai ripetuto come testo o blocco di codice nella risposta, va solo nel file.

Se l'utente preferisce fornire tutto subito senza attendere le domande di Claude, può scrivere direttamente:

```
Argomento: [...]
Classe: [...]
Materia: [...]
Distribuzione (opzionale): [...]
Note aggiuntive (opzionale): [...]
```

**Vincoli che Claude deve rispettare:**
- Il campo `tipo` deve essere esattamente uno tra: `mcq`, `vero_falso`, `completamento`, `testo_libero`
- `rispostaCorretta` per `vero_falso` deve essere esattamente `"vero"` o `"falso"`
- Ogni domanda `vero_falso` deve avere `rispostaAttesa` con una sola frase concisa di spiegazione
- `rispostaCorretta` per `mcq` deve essere identica (carattere per carattere) a una delle `opzioni`
- Ogni domanda `mcq` deve avere `rispostaAttesa` con una sola frase concisa di spiegazione
- Non aggiungere `rispostaCorretta` nelle domande `completamento` o `testo_libero` (correzione manuale)
- Ogni domanda `completamento` deve avere `rispostaAttesa` (risposta di riferimento per il docente, non usata per correggere automaticamente)
- Ogni domanda `testo_libero` deve avere `rispostaAttesa` con la risposta ideale completa o i punti chiave — è visibile solo al docente durante la correzione
- Non aggiungere `opzioni` nelle domande che non sono `mcq`
- Non aggiungere `peso` o `griglia` nelle domande che non sono `testo_libero`
- `peso` deve essere un intero da 1 a 10; se omesso vale 1
- Le chiavi di `griglia` devono essere esattamente tra: `completo`, `incompleto`, `parziale`, `insufficiente`
- Rispettare l'ordine: prima `vero_falso`, poi `mcq`, poi `completamento`, infine `testo_libero`
- Il titolo deve seguire il formato: `[Materia] — [Argomento]`
- Non generare il quiz finché argomento (specifico), classe e materia non sono noti
- Il quiz non deve mai contenere un solo tipo di domanda: rispetta sempre i minimi per tipo della tabella
- Il numero totale di domande deve riflettere l'ampiezza dell'argomento (fascia Ristretto/Medio/Ampio) e non scendere mai sotto il minimo assoluto della fascia scelta (4 / 8 / 14)
- Apici e pedici vanno scritti con caratteri Unicode, **mai** con `^`, `_`, numeri/lettere in linea o notazione LaTeX (`$...$`, `\(...\)`) — LaTeX non viene renderizzato dalla piattaforma e appare letteralmente sullo schermo
- Il JSON va sempre creato come file scaricabile, mai incollato o ripetuto come testo/blocco di codice nella risposta in chat

---

## Checklist prima di importare

- [ ] Il JSON è sintatticamente valido (nessuna virgola mancante, parentesi chiuse)
- [ ] Il titolo segue il formato `[Materia] — [Argomento]`
- [ ] Ogni `mcq` ha almeno 2 opzioni, `rispostaCorretta` identica a una di esse e `rispostaAttesa` con una spiegazione concisa
- [ ] Ogni `vero_falso` ha `rispostaCorretta` uguale a `"vero"` o `"falso"` e `rispostaAttesa` con una spiegazione concisa
- [ ] Nessuna domanda `completamento` o `testo_libero` ha il campo `rispostaCorretta`
- [ ] Ogni domanda `completamento` ha il campo `rispostaAttesa`
- [ ] Ogni domanda `testo_libero` ha il campo `rispostaAttesa` con la risposta ideale o i punti chiave
- [ ] Nessuna domanda non-`mcq` ha il campo `opzioni`
- [ ] `peso` e `griglia` compaiono **solo** in domande `testo_libero` — controllato una per una, nessuna eccezione
- [ ] `peso` è un intero da 1 a 10; le chiavi di `griglia` sono tra: completo, incompleto, parziale, insufficiente
- [ ] Le domande sono ordinate: vero_falso → mcq → completamento → testo_libero
- [ ] Il quiz include almeno vero_falso, mcq e completamento (non un solo tipo)
- [ ] Il numero totale di domande rispetta il minimo assoluto della fascia scelta (Ristretto ≥4 / Medio ≥8 / Ampio ≥14)
- [ ] Apici e pedici usano caratteri Unicode — nessun `^`, `_`, LaTeX (`$...$`) o notazione in linea
- [ ] Le domande che richiedono una rappresentazione grafica (Lewis, VSEPR, diagrammi...) chiedono esplicitamente foglio + foto
