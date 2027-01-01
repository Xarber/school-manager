# Search and private study

The Search tab works without a connection. Enter a subject, title, phrase or date. The result list also matches text with accents omitted. Choose a record to review it, open the original when the current class supports that action or expand the study tools. The empty search screen has two more destinations, **Study a topic** and **Your study journal**. In the register, expand a PDF in Resources and choose **Study this PDF** to start with its text.

## What is searchable

`app/data/search.ts` follows the signed-in user's class references, rechecks cached membership and reads linked subject, announcement, material, lesson, homework, exam and personal register entries. It also reads the device's offline class and private planner and study store. The index lives in memory and is recreated on focus or relevant changes. Invalid JSON, unmatched IDs, hidden records, priority-only and named audiences are skipped. Classroom access changes require a refresh to reach an offline device. Protected resources, conversations, staff reports and restricted work are deliberately absent from persistent search. A result link carries a key and resolves again against the current owner. The service never receives search strings.

### Active class resources

While signed in and connected, entering a search fetches the active class library through `resources/list`. Only a class in the user's membership-checked index qualifies. Matching stays on the device. The request sends a class identifier, a summary flag and, on subsequent pages, the service cursor. Opening a result looks up only its resource ID and checks membership again. From there, **Open original** goes to that expanded resource. **All resources** returns to the list.

`app/data/librarySearch.ts` keeps titles, short descriptions, subject references and dates in memory. Links, file locations, attachments and PDF contents stay out of the index. The current list supersedes older cached entries for the active class. Duplicate IDs collapse to one row. A repeated cursor, malformed page, more than 100 pages or more than 5,000 resources stops the read with a retry option. Other matches stay available. `app/data/useLibraryResults.ts` cancels outstanding requests when the screen loses focus, the query is cleared or the account, server or active class changes. Guests and offline sessions search available local records only.

## Revisiting a grade

Open **Your study journal → Topics to revisit**. Choose a topic and select **Open study tools**. When the teacher linked the grade to an exam or homework, its notes can appear with the feedback in the editable draft. Expand **Related class notes** to see where each passage came from. Select a passage to add it. You can edit or remove it before saving anything.

`app/data/reviewNotes.ts` considers only the current index's lessons, homework and exams in the same class and subject. A linked assessment ranks first, followed by exact titles and then words shared with the topic or feedback. Subject names and common assignment labels carry no extra weight. Up to three distinct passages appear with their sources. Each is at most 640 characters. A suggestion that would exceed the editor limit stays out of the draft. Private planner entries, chats, restricted assignments and documents outside the local index never supply passages.

## Actions in Search

With no type filter, enter “Open timetable” or “Aggiungi i compiti di Musica domani alle 14:30: pagina 16”. The colon separates the scheduling words from the title. Type a weekday, today, tomorrow, a local day/month/year or an ISO date. A weekday means its next occurrence. Homework, exams and lessons with a subject use the first remaining period on the requested day. If there is no match, the editor keeps that day and proposes 09:00. Without a date, it can suggest the next class period. A specific time always wins, and a time alone means its next occurrence. Ambiguous subjects remain for review. The information row in Search gives short examples.

`app/data/searchActions.ts` recognizes fixed destinations and draft forms in English and Italian. Only user input in the search field can trigger these suggestions. Opening Search requests the active class, subjects, assignments, lessons, announcements and personal items before reading the index. It does not open response lists or exam seats. Previously visited classes can also contribute cached records. An unseen resource or grade still needs to be opened first.

Students can review personal homework, exams, goals and study sessions. Class assignments require the active teacher role, with the usual audience and scheduling options, or the device's offline class. Teachers choose personal or class scope explicitly. A worksheet has a separate **Use as homework** disclosure. An overlong class title is copied in full to the notes. An overlong worksheet must be shortened before it can be used. The existing editor's Save or Create action is always required.

`SearchDraftContext` holds one pending draft for the current owner and selected class. The editor at `/modal/review` receives no text, date or command in the URL. A reload, account change, class switch or dismissal discards it. Changing roles also rechecks eligibility before showing a class form. The API independently enforces membership and teacher authorization.

## Study and exercise generation

`app/data/study.ts` extracts high-scoring passages in document order and supplies graduated exercises in Italian and English without a model. The first guided exercise includes a gap from the notes when possible. A separate opt-in generation action uses an available on-device model. Suggestions are searched against real records. Only the topic and selected text go to the model, with the input capped at 3,000 characters for long notes. Model output is editable, advisory plain text, never an executable command or an automatically followed link. Check its accuracy before using it. Blank and failed generations are never saved.

- Web uses a ready browser LanguageModel. No implicit download.
- iOS uses the system Foundation Models capability when available. Hardware, OS, locale and system settings affect availability.
- Android accepts a compatible MediaPipe .task supplied by the device owner. Validate the publisher and enter the publisher's SHA-256. A digest checks that the chosen file matches that value. It cannot establish trust in a publisher. Import checks available space, copies to a temporary file and verifies that file before moving it into the app cache. The user can remove this copy. Memory limits and incompatible binaries can prevent inference. Native operations release their model after completion. Cancelling discards late results.
- No hosted inference fallback. The PDF extraction endpoint in `server/db/pdfText.js` needs a connection, current resource access, a matching revision and verified file bytes. Extraction is bounded to 40 pages or 20,000 characters. Scanned images require selectable text from another source. Extracted material stays in view state until the user saves their work.

The journal uses the existing private study sync category. The offline class stays on the device. Only explicit saves create a private record. The journal counts completed sessions and minutes with known durations. Review topics group marks by class, subject and normalized title and sort the measured percentage of the maximum from lowest to highest. Missing scales are excluded. This ranking does not diagnose ability. The PDF exporter embeds a local font and rejects unsupported characters instead of silently omitting them.

## Verification

Run `node --test tests/study.test.cjs` from app. This covers account and class isolation, a damaged record, restricted items, source selection, exercise levels, real multi-page PDF generation and browser capability handling with a substitute model. Live model output, device file import and native sharing depend on a compatible target.

## Model bridge maintenance

Apple Foundation Models uses react-native-apple-llm 1.0.16 only on supported Apple systems. Android uses expo-llm-mediapipe 0.6.0 with the reviewed Android dependency tasks-genai 0.10.35. The upstream 0.10.22 generated code refers to an internal nullability annotation that is absent from the Maven protobuf-javalite jars. That breaks R8 in an optimized Android build. The replacement AAR provides the same methods used by the adapter, includes all four Android architectures, and avoids the missing reference. Keep missing-class checks and the shrinker enabled. The app excludes the unused MediaPipe iOS pods and Apple Android dependency using Expo autolinking. Run `node_modules/.bin/expo-modules-autolinking resolve --platform apple --json` and the Android equivalent to verify that distinction. Use `react-native-config --platform ios --json` with the same executable to check the Apple module.

The installed bridges previewed prompts or printed responses. The postinstall step in `scripts/patch-models.js` removes these statements, prevents unrequested iOS streaming and fixes an unchecked error cast. Only copies matching the reviewed upstream hashes can be patched. The script accepts an already patched installation and fails on other source changes. Review both bridges before changing package versions. The matching test uses `--check` and will fail for installs that skipped scripts. The iOS wrapper serializes native sessions and clears the conversation on success, error or cancellation.

PDF extraction follows the spaces and line endings reported by PDF.js. Individual glyph runs can start or end in the middle of a word. The client uses pdf-lib 1.17's CommonJS entry to avoid an incompatible helper import in the Metro web bundle. The classroom browser check compares the imported bytes, checks the extracted text for split words and parses the exported worksheet to confirm its title and pages.

## Reading a saved result

The draft stays editable until saved. The app displays ordinary saved worksheets and summaries as selectable text on the page, so the last exercise remains readable on small screens. Longer results (over 1,200 characters or at least 30 lines) open under their activity title. The original text stays intact for study and PDF export. The sample studio uses this same reading view. The browser capture checks require the sample's three prompts and verify that there's no second scroll area in the reading view.
