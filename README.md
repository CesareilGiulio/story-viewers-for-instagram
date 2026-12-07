# Story Viewers & Followers Check for Instagram

Estensione per Opera e Chrome che mostra chi ha visto le tue storie Instagram e, tra questi, chi non ti segue, chi non ricambia e chi non segui tu. Gira dentro instagram.com con l'accesso che hai già fatto nel browser: niente password, niente server. Lo storico resta nel browser.

Non è affiliata a Instagram né a Meta.

## Installazione

1. Scarica la cartella dell'estensione (su GitHub: **Code → Download ZIP**, poi estrai) e mettila in un posto fisso, per esempio in Documenti. Opera la legge da lì, quindi dopo non va spostata né cancellata.
2. Apri `opera://extensions`.
3. Attiva **Modalità sviluppatore** (interruttore in alto a destra).
4. Premi **Carica estensione non pacchettizzata** e scegli la cartella che contiene `manifest.json`.
5. Apri instagram.com, o ricaricalo con F5 se era già aperto.

In basso a destra compare un pulsante con un occhio.

Opera a volte avvisa che hai estensioni in modalità sviluppatore: è normale. La modalità però deve restare attiva, altrimenti l'estensione si spegne.

Gli stessi passaggi valgono per Chrome (`chrome://extensions`), Edge, Brave e Vivaldi.

## Uso

Il pulsante apre un pannello con due schede.

**Storie** elenca le tue storie:

- quelle ancora online;
- quelle scadute da meno di 48 ore, per cui Instagram mostra ancora chi le ha viste;
- quelle più vecchie, se le avevi analizzate prima.

Premi **Analizza** su una storia: l'estensione scarica tutti i visualizzatori. A metà puoi interrompere con **Annulla**. Alla fine li divide in tre gruppi:

- **Non ti segue**: ha visto la storia ma non ti segue;
- **Non ricambia**: lo segui, ma lui non segue te;
- **Non lo segui**: ti segue, ma tu non segui lui.

Ogni lista si può filtrare per username o nome ed esportare in CSV (si apre in Excel).

Se analizzi di nuovo la stessa storia, i nuovi visualizzatori si sommano a quelli già salvati.

**Storico** mette insieme tutte le storie analizzate e mostra quante ne ha viste ciascuno, per esempio 3/4. È il modo per capire chi guarda sempre.

Instagram mostra i visualizzatori solo per 48 ore dalla pubblicazione. Se vuoi tenerli, analizza la storia entro quel limite.

## Privacy

L'estensione parla solo con instagram.com, e solo quando la usi. Cookie e token li legge al momento della richiesta, come fa il sito, ma non li salva da nessuna parte.

Nel browser (`chrome.storage.local`) salva, per ogni account, le storie analizzate e chi le ha viste: username, nome, foto e se vi seguite.

Per cancellare tutto:
- dalla scheda Storico, con **Cancella storico**;
- oppure rimuovendo l'estensione da `opera://extensions`.

### Ritmo delle richieste

Le richieste sono poche e distanziate:
- tra una pagina di visualizzatori e l'altra c'è una pausa casuale di 1-3 secondi;
- l'elenco delle storie si ricarica al massimo ogni 5 minuti, a meno che tu non prema Aggiorna;
- se Instagram chiede di rallentare, l'estensione aspetta 15 secondi, poi 30, 60 e così via, e dopo 5 tentativi si ferma.

Resta il fatto che usa le API interne del sito web, non un servizio ufficiale. I termini di Instagram non prevedono strumenti del genere, quindi non esagerare.

## Aggiornare

Se cambi i file:
1. premi l'icona di ricarica sulla scheda dell'estensione in `opera://extensions`;
2. ricarica Instagram con F5.

Lo storico non si perde.

## Se qualcosa non va

**Il pulsante non compare.** Ricarica la pagina. Se ancora non c'è, controlla in `opera://extensions` che l'estensione sia attiva. Funziona solo su www.instagram.com.

**«Non sei collegato a Instagram» o «Sessione scaduta».** Rifai l'accesso e ricarica la pagina.

**«Instagram chiede di rallentare».** L'estensione riprova da sola. Se si ferma, aspetta qualche minuto.

**Una storia scaduta non si analizza più.** Sono passate le 48 ore. Restano i dati salvati, se ce ne sono.

**Alcune foto profilo mostrano solo l'iniziale.** I link delle foto di Instagram scadono. Il resto è giusto.

**Errori tipo «Instagram ha rifiutato la richiesta» o «Risposta inattesa».** Prima prova con F5. Se l'errore resta, probabilmente Instagram ha cambiato qualcosa. Di solito cambia il `docId` della query delle storie, in [`src/config.js`](src/config.js); il modo in cui vengono lette le risposte sta in [`src/api.js`](src/api.js).

Per trovare i valori nuovi c'è [`strumenti/ig-recorder.js`](strumenti/ig-recorder.js):
1. apri instagram.com, premi F12 e vai in Console;
2. incolla il file (la prima volta Opera chiede di scrivere `allow pasting`);
3. segui i passi del pannello;
4. scarica il report.

Il report è anonimizzato: niente cookie, token, username o nomi. Gli endpoint che funzionano oggi sono descritti in [`strumenti/ENDPOINTS.md`](strumenti/ENDPOINTS.md).

## File

```
manifest.json
icons/
src/config.js        endpoint e tempi (la prima cosa da guardare se Instagram cambia)
src/api.js           tutte le chiamate a Instagram
src/analysis.js      gruppi e frequenze
src/storage.js       storico
src/util/            richieste HTTP, CSV
src/ui/              pannello
src/main.js          avvio
strumenti/           registratore e note, non caricati dall'estensione
```

È JavaScript semplice, senza dipendenze né build.

## Licenza

MIT, vedi [LICENSE](LICENSE).
