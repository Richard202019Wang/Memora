# Organize a private notebook

## Phase 16 · Types and related notes

Open a saved note on the board. Select the type below the content to set its purpose or create a custom type of up to 32 characters. Confirm a good suggestion with one click. Choose **Let Memora choose** to undo a manual choice. **All types** filters the full board alongside search, favorites and media filters. The English and Simplified Chinese interfaces share the same saved types. Personal labels keep their spelling.

A trip itinerary can be a **Plan** and a hotel booking an **Order**. Both can appear in **Related notes**. Follow a link and use **Back** to return. These are live similarity suggestions. They do not assert a factual relationship or restrict the sources available to Ask Memora.

- The [background worker](../memora-server/src/main/java/com/memora/assistant/NoteOrganizer.java) uses existing embeddings. It looks at up to five manually classified neighbors from this account. Each note contributes one mean vector, even when it includes a long PDF. Automatic suggestions never vote. A confirmed change can influence subsequent processing. It does not train model weights or relabel the entire board.
- Each voting neighbor needs cosine similarity above 0.65. Its weight is the squared excess over 0.65. The best match must reach 0.75. One class must receive at least 80% of the weight from at least two examples, or a near duplicate must reach 0.94. These are conservative heuristics. A group of similar documents may still serve different purposes.
- Without a strong vote the local 4B reader chooses a built-in type or leaves the note uncategorized. A custom type needs a confirmed example to participate. A user's explicit choice always has priority.
- The [reader](../memora-server/src/main/java/com/memora/memory/OrganizationController.java) can show four nearby notes, regardless of type. A shared title term or pair of Chinese characters can qualify a more distant match. A missing link does not imply the underlying notes are unrelated.

## Phase 17 · Reminders

Open **Reminders** on the board to see due, upcoming and disabled items. Select a title to open the source. Select a time to change it or use the switch to pause an individual reminder. Time edits respect the current switch. **Add reminder** allows up to 20 additional manual times per note. Use the time editor to remove a manual reminder.

The local worker considers up to eight distinct future dates from the title and the first four indexed excerpts, bounded to 1,800 characters combined. These may include extracted attachment text. The [date parser](../memora-server/src/main/java/com/memora/assistant/ReminderDates.java) handles local calendar dates with an explicit year such as `2031-04-22 15:00`, `April 22, 2031 at 3 pm` and Chinese year-month-day notation. For natural phrases such as “next Friday”, recurring events, dates without a year or a time in another zone, set a time manually.

The model decides whether each date represents an upcoming commitment. Only dates from the original text are eligible. Active events start enabled. Times use the server's local zone for detection and the device's zone for display and manual entry. Check the time when traveling. The default is 30 minutes before a timed event, at the event if less than 30 minutes remain, or 9 am on a date without a time. Impossible or ambiguous local times are skipped during extraction.

Reminders live in PostgreSQL. The signed-in web app checks for changes about every 30 seconds and on focus. The in-app alert appears while the app is running and still shows missed items on return. The agenda shows up to 100 entries with active items first and the most recent overdue items ahead of upcoming ones. Each note has its own list. Closing the browser, losing the connection or suspending a phone can delay alerts. There is no external push or email delivery.

A content edit hides the previous automatic results until processing catches up. The same detected event time retains its switch and edited reminder time. A changed event time counts as a new event. Manual reminders survive content edits. Deleting the note removes its reminders. Review important dates yourself. The model can misinterpret a sample document or miss a commitment.

## Installation and checks

Verify an [encrypted snapshot](backup.md) before upgrading. Flyway V23 adds columns and reminder rows. V24 adds a PostgreSQL backlog index and resets the worker lease on edits. For rollback use the previous version with the matching snapshot restored separately. Stop other writers before switching.

The worker uses a single background lane and waits for foreground reading before starting a model request. A request already in flight may still compete with a question. A two-minute lease allows recovery after interruption. Processing starts after local indexing and includes older notes. A model outage can delay automatic work. Manual choices and reminders still work. No external service or additional model is required.

Run the [browser checks](../scripts/e2e/README.md) on an isolated server with the JVM clock set to America/Toronto. The three [synthetic groups](../scripts/e2e/organization-cases.json) use future dates and need updating when those dates pass. Each group uses a new account with no confirmed examples. The application evaluated 36 notes with Qwen3 4B Instruct. These are small development checks of type selection and scheduled instants. They do not measure general accuracy, notification delivery or related-note recall.

| Group | Matching types | Expected times found | Extra times |
| --- | --- | --- | --- |
| Initial examples | 10/12 | 4/4 | 0 |
| Second development group | 9/12 | 5/5 | 1 |
| Fresh group | 10/12 | 5/5 | 0 |

An earlier model response used a variable-length list of date IDs and missed all five expected times in the second group on one run. Each date now needs an explicit active or inactive decision. The remaining false reminder came from a sample lease. A separate browser check exercised a custom label and a duplicate note. The 36-note evaluation does not measure personalized kNN quality.
