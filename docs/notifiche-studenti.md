# Notifiche agli studenti

Lo staff assegna le lezioni dall'elenco Lezioni o dal pulsante **Assegna studenti** nella pagina della singola lezione; nella stessa pagina può anche modificarne titolo e informazioni. I test si assegnano dal pulsante **Assegna studenti** nella gestione Test. Un test collegato a una lezione non viene più assegnato automaticamente dopo l'attivazione descritta sotto. Le assegnazioni già esistenti non vengono duplicate né rinotificate. Il caricamento di materiale, compiti o voti da parte dello staff genera una notifica; per un caricamento multiplo viene generata una sola notifica.

Nell'elenco Lezioni, il pulsante **Assegna argomento** accanto a un argomento permette di scegliere uno studente e deselezionare le lezioni da escludere. Le lezioni aggiunte successivamente sono incluse automaticamente; non viene però generata una nuova notifica al momento della loro aggiunta. Le assegnazioni singole restano indipendenti: una lezione assegnata singolarmente rimane accessibile anche se esclusa dall'argomento o se l'argomento viene rimosso. I test continuano a seguire la propria modalità di assegnazione.

Lo studente trova le notifiche nella campanella e può attivare le push per ciascun dispositivo nella pagina Notifiche. Serve HTTPS e il consenso del browser. Su iPhone e iPad occorre aggiungere la piattaforma alla schermata Home, aprirla da lì e attivare le notifiche nell'app.

Le push distinguono l'assegnazione di un test, l'assegnazione di una lezione e il caricamento di materiale, senza mostrare nomi o dettagli dei contenuti. La pagina Notifiche include una guida per controllare i permessi del browser e del dispositivo; il rilevamento è indicativo e le scelte possono essere corrette manualmente. Le push sono disponibili anche su PC e tablet con browser compatibile.

Anche admin e operatori hanno una campanella e possono attivare le push per dispositivo. Ricevono un avviso quando uno studente inizia un test (prima risposta o allegato) e quando lo consegna; gli avvisi contengono il nome dello studente e il titolo del test anche nelle push, quindi possono essere visibili sulla schermata di blocco. Le notifiche in piattaforma sono personali e aprono il test relativo. La modifica di una consegna esistente non genera un'altra notifica; dopo l'azzeramento, un nuovo avvio e una nuova consegna vengono notificati nuovamente. Non vengono creati avvisi retroattivi.

Un browser condiviso può avere una sola iscrizione push per questa piattaforma: se un altro account attiva le push nello stesso browser, l'iscrizione passa al nuovo account. Le notifiche già salvate restano personali.

DuckDuckGo su Windows potrebbe non supportare le push; in caso di problemi si può usare Edge o Chrome per attivarle, continuando a leggere le notifiche nella piattaforma anche su DuckDuckGo.

Nella scheda Test dell'aula e nei risultati per lo staff, i test sono distinti in **Da iniziare**, **In corso**, **In attesa di correzione** e **Concluso**. Un test passa in corso alla prima risposta o al primo allegato; lo stato è visibile allo staff, ma la bozza delle risposte rimane solo nel browser usato dallo studente. Gli avvii precedenti all'introduzione di questa funzione non sono ricostruibili finché lo studente non riapre una bozza locale.

Il comando Indietro del browser o del dispositivo torna dal test alla scheda di provenienza. Per un test non consegnato viene chiesta conferma, come con **Esci**; la bozza resta solo nel browser originale. Il comando Avanti riapre il test.

Le notifiche in piattaforma sono salvate insieme alle assegnazioni o ai metadati dei file. Le push vengono inviate successivamente, senza coda né nuovi tentativi automatici: un errore viene registrato e segnalato allo staff, ma la notifica rimane consultabile nella piattaforma. Se il browser non è iscritto non viene inviata alcuna push.

## Configurazione e passaggio in produzione

Non eseguire l'attivazione prima di aver verificato il deployment in un ambiente di prova con una copia del database e aver predisposto un backup.

1. Generare una coppia VAPID con `npx web-push generate-vapid-keys`. Configurare nell'ambiente Vercel `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` (un indirizzo `mailto:` o URL di contatto validi). La chiave privata deve restare segreta. La chiave pubblica è incorporata nella build: configurarla prima del deployment. Conservare stabilmente la coppia; sostituirla richiede una nuova iscrizione dei dispositivi.
2. Concordare una pausa di assegnazioni di lezioni e test, modifiche ai collegamenti test-lezione e caricamenti di materiali. Non riprendere mentre sono in esecuzione versioni precedenti del codice.
3. Eseguire il deployment e verificare che lo schema sia aggiornato e che tutte le istanze attive usino la nuova versione. Il comando di build Vercel usa `prisma db push`; non utilizzare indiscriminatamente `prisma migrate deploy` sulla produzione, poiché la cronologia migrazioni non riflette completamente lo schema esistente.
4. Con le credenziali del database corretto, dalla stessa versione del codice e sempre durante la pausa, eseguire `node scripts/attiva-quiz-manuali.js`. Nella stessa transazione lo script copia gli accessi derivati dalle lezioni nella tabella delle assegnazioni e attiva la nuova modalità, senza creare notifiche retroattive. Una successiva esecuzione non ripete il backfill.
5. Verificare su account di prova la conservazione di un test già visibile, l'assegnazione manuale a più studenti, la mancata assegnazione automatica dei nuovi test collegati, le notifiche e l'apertura dei collegamenti. Verificare separatamente una push reale su un dispositivo che ha dato il consenso. Solo dopo riprendere le attività.

In caso di errore fermarsi e mantenere la pausa: verificare log, schema e risultato dello script prima di riprovare. Un rollback del codice dopo l'attivazione non sincronizza le nuove assegnazioni manuali con il vecchio modello e può alterare gli accessi; va pianificato con un backup e una riconciliazione dei dati, non improvvisato.
