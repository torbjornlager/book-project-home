# Trinity SXML Studio

A browser-only visualiser, graphical editor and live runner for SXML 0.2
statecharts (book chapter "The statechart behavior", Appendix C).

## Run it

Open the [hosted SXML Studio](https://trinity.elfenbenstornet.se/sxml-studio/),
or [start with example 03](https://trinity.elfenbenstornet.se/sxml-studio/#03).
It is served by this repository’s existing GitHub Pages site. The app is entirely
static: its editor, Web Worker, bundled WebAssembly engine and Prolog sources
are loaded from this directory. No build step or Prolog server is needed.

For local use:

Web Workers need HTTP, so serve this folder with any static server:

    python3 -m http.server 8080      # then open http://localhost:8080/

`index.html#03` opens example 03 directly.

Use **Open → Open document…** for a local file or a cloud-drive location available through
your device’s file picker. **Open → Open example** lists the 17 examples hosted in this
repository. Each example opens as a fresh working copy; saving never modifies
the hosted original. **New document** starts a blank chart. Click or tap the
filename above the editor to rename the working document. Enter confirms and
Escape cancels. Names without an extension get `.xml`; the name is remembered
in recovery and used by Save document, Save SVG and Save PNG. Renaming in the app does
not rename an existing file on your device.

**Save document** saves the XML source. The diagram toolbar’s **Save diagram**
menu offers **Save SVG** (vector) and **Save PNG** (image), on desktop and iPad.
Enable **Transparent** in that menu for either format, or leave it
off to include the current theme background. PNG uses up to twice the diagram
resolution, bounded to 4096px per side and 16 million pixels for mobile memory.
These actions open a Save As dialog in supported browsers, where you can choose a filename and
location (including cloud drives provided by your device). Other browsers use
ordinary downloads; their download settings control the destination. Cancelling
a save leaves the document unsaved.

The current document is recovered automatically after a reload, including
unsaved or unfinished XML and nested-chart edits. Recovery is stored only in this
browser and site address; it is not a substitute for saving a file. New/Open asks
before discarding unsaved work. **Back to parent chart** returns from a nested
chart, whose changes remain part of the parent document. Existing browser data
is used once to recover the previously selected document and its parent chain.

System mode is the default. The mode buttons beside **Tour** offer System, Light and
Dark, and remember the choice. System follows the device’s colour mode, including
changes while the app is open. **Settings → UI typography** adjusts interface
font size (90–150%) and weight (Light through Bold), including the source editor
and trace output. **Reset fonts** restores 100% and Medium (the default). These preferences
are remembered across reloads; diagram text has its own **Appearance → Style** controls.

The toolbar’s **Appearance ▾** button opens a panel with **Layout** and **Style** tabs.
It opens on Layout each time. **Style** includes state header colours (`#f5f5f5`
by default in Light mode) and active state header colours (green by default).
Dark mode uses charcoal headers (`#2b343a`), deep green active fills (`#203f34`),
mint borders and activating transitions (`#76c7a4`), and off-white header text
(`#dce5e3`). Header colours are saved separately for each mode; changing or
resetting them in one mode keeps the other mode’s colours. Header text uses
black or white to stay readable. The selected active colour fills headers and the whole body of atomic states.
Active borders and incoming transitions share a darker shade in Light mode
and a brighter shade in Dark mode.
Incoming transitions are twice the normal thickness, with arrowheads 25% larger. **Style** also adjusts transition thickness,
arrowhead size, state border thickness, and transition label size. **Reset appearance** restores the original styling. These preferences are remembered in this browser
and included in SVG and PNG exports. Style remains available while
a chart runs, with selection and execution highlights kept distinct. Label size
and transition thickness recalculate the layout; use **Fit** if needed.
**Label background** defaults to transparent (0%) and controls the backing behind transition text, from fully
transparent to solid, including highlighted labels; the text itself stays opaque.
Active compound and parallel states highlight their headers with the same green
background as active atomic states, while keeping their child areas neutral.

Toolbar blocks have 2.5 mm gaps and wrap onto left-aligned rows when space is
limited, keeping every block visible.

The canvas toolbar starts its Layout group with **Direction**, followed by
**Horizontal spacing** /
**Vertical spacing** buttons (arrows between bars); each spacing button opens a
slider (0–100%, default 50%) with **Reset to 50%**. These sliders follow physical
horizontal and vertical gaps, including parallel regions arranged across the
chart’s overall direction, independently of nested-state padding. The **Direction** button
switches between horizontal and vertical flow;
its icon shows the direction to switch to. Spacing tunes the automatic
layout.
**Reset** returns to
50%; 100% uses the original gaps. At 0%, the adjustable
gaps are removed; node sizes, label sizes, padding and label clearance still apply. They recompute the ELK
layout without scaling text or label boxes, and keep the current zoom
for comparison. Use **Fit** if needed. The dropdown closes with Escape or a click outside it. Preferences are stored
in this browser; spacing controls are disabled while a chart is running. Nested
states, routing and label clearance can limit compaction or change the arrangement,
so a smaller spacing value does not guarantee a proportionally smaller chart.

The Layout tab contains controls for post-compaction to shorten
edges, space-efficient transition-label placement, and a preference for SXML
state/transition order. Additional controls adjust self-loop clearance (0–40 px),
straight versus balanced state placement, and layout effort (1, 7 or 20). Higher
effort can take longer and does not guarantee a better diagram. Nested-state
padding can be compact, normal or roomy, preserving the heading and action
compartments. Transition labels can use automatic side selection or a consistent
side (above/below for horizontal flow, right/left for vertical flow). Defaults retain
the existing layout behaviour. These
preferences are remembered separately, and **Reset layout** restores them
without changing spacing. They change only the diagram, not the source or
transition priority. If the bundled ELK rejects a combination of layout options,
Studio retries with the unsupported option disabled and reports the fallback
in the Advanced layout panel.
Run `node tests/layout-experiments.cjs` for the nested-chart regression checks.

## What it does

- Draws the chart in the book's notation: nested states, dashed lines between
  parallel regions, dashed arrows for eventless transitions (no `on` or `after`), without an “Eventless” diagram label, initial dots, H / H* history, bullseye finals. Entry/exit
  actions, deferrals, spawns and targetless transitions are listed inside
  their state; `<datamodel>` appears as a note. A chart may have at most one
  `<datamodel>`, directly inside `<statechart>`; states and parallel states cannot declare one.
- Diagram and source stay in step both ways. Selecting in one highlights the
  other. Diagram selections mark the source with a green gutter bar; the source
  scrolls only when the entire selected element is outside the visible area.
  A graphical edit rewrites only the lines it concerns: every
  untouched element, comment and blank line keeps its source text exactly.
  Diagram hover tips appear after one second and show full text, including
  final-state entry actions.
  Undo/Redo covers both and is disabled while a chart starts or runs, including
  keyboard shortcuts. These controls undo edits. Delete a selection through its
  floating toolbar, the Inspector, or
  the Delete key.
- Editing: add states on the canvas; use the Inspector’s Type field to choose
  parallel, final or history. Default labels
  are `s0`, `s1`, … for states, `p0`, `p1`, … for parallel states, `f0`, `f1`, …
  for final states, `h0`, `h1`, … for history states, and `e0`, `e1`, … for events. Use the
  Transition shortcut (key T) to connect states, and edit in the Inspector. Transition
  order determines priority. Renaming a state updates references; Delete removes
  it together with transitions that target it.
- On-canvas editing: double-click a state's name to rename it in place (references
  are updated, as in the Inspector). Double-click a transition label, or an
  internal transition listed inside a state, to edit its trigger and guard in the
  label's own notation: `event [guard]`, `after 2 [guard]`, or `[guard]` alone for
  an eventless transition. Actions stay in the Inspector. Double-click empty canvas,
  or the body of an expanded compound or parallel state, to add a state there and
  name it at once. Enter saves, Escape cancels; every edit is undoable. While a
  chart runs, double-click opens the Inspector instead.
- A selected state shows a small floating toolbar
  (add child, new transition, connect to existing state, delete).
  Choose **Connect to existing state**, then click the target state; Escape cancels.
  New transition
  adds a sibling state with a transition to it (placeholder event `e0`, `e1`, …),
  then lets you name the event on the canvas. Automatic layout chooses the new
  state’s position.
- Layout: ELK arranges the diagram automatically after edits. States, transition
  labels and datamodel notes have no manual positions. Gray state headers cover transition lines and labels
  in both layout directions; the original automatic routes stay intact. Drag empty canvas to pan, or hold **Space** and drag anywhere in the diagram;
  wheel and trackpad scrolling do not pan the chart. Zooming, selection, double-click editing and the state toolbar remain
  available. **Fit** fits the chart to the pane; **Direction** switches the overall
  flow. Layout direction and each parallel
  state’s region arrangement are saved in a trailing `<layout>` comment.
  Loading an older diagram discards its saved state, label and note coordinates,
  including those in inline spawned charts, while preserving direction and region
  arrangements. Use the spacing and Advanced layout controls to tune the diagram.
- Parallel states have a **Region arrangement** selector under
  **Advanced layout → Selected parallel state — [name]**:
  Stacked (the default), Side by side, or Follow chart. Each parallel state can be set
  independently; separators follow the arrangement. Select a parallel state in
  the diagram to show its controls; other selections show a selection hint.
  The **Whole diagram** section keeps the browser-wide layout preferences, and
  **Reset whole-diagram layout** leaves region arrangements unchanged.
  The choice is saved in the
  layout comment and survives direction changes, renaming and reloads.
  Transitions that cross region boundaries require the shared chart direction,
  so independent arrangements are unavailable for those parallel states.
- Nested charts: the inline chart of a `<spawn type="statechart">` is drawn
  inside the state that owns it. Double-click it (or use the button in the
  Inspector) to open it as a document of its own; edits there are stored
  back into the parent's CDATA section. During a run, a nested chart whose
  own `trace(true)` option is set shows its active states too.
- Checks the Appendix C rules that need no Prolog engine (ids, initial,
  targets, on/after, spawn operands, vocabulary). The engine validates again
  when the chart is run.
- Run chart spawns the document in the real SWI-WASM interpreter with
  tracing on, and animates the active configuration and fired transitions.
  Datamodel notes update in place with current facts and rules during a run.
  The chart’s datamodel note sits outside the state boxes. Clicking the note
  selects the chart and opens its Datamodel section in the Inspector.
  Snapshots follow live chart actions, with new clauses briefly
  highlighted; source XML is unchanged. Rules retain line breaks and indentation.
  Notes show up to 16 lines at once, with native vertical and horizontal scrolling
  to read complete clauses and blank lines between runtime clauses. New runtime
  clauses scroll into view automatically; other redraws preserve the scroll position. Saved SVGs
  retain a plain SVG preview with full hover text. Rule bodies are never executed for inspection.
  Halt or restart clears the live display. Try example 09 and send its integers
  query to watch the GCD calculation update `int/1`.
  Events from the document's trailing `<example events>` comment become
  **Send example events** buttons in the Runner panel. Events end with a period; blank
  lines are optional. Button labels and sent events omit the terminating period.
  Editing XML comments, including this event list, keeps the chart running and
  preserves its trace log. Event buttons update as the comment changes. Changes
  to the machine itself still stop the old run.
  Clicking a button sends its event to the running chart; buttons are disabled
  while stopped, busy or finished. Older bundled copies saved in
  this browser have their example comments updated when opened, preserving
  chart edits and layout settings. Clicking a transition while
  the chart runs sends its event.

Font families are defined once in `studio-fonts.css`: one system UI family and
one monospace family for the XML editor, Prolog fields, diagram code, hover
tips and inline editing. Diagram measurements and SVG/PNG exports use those
same families. Text sizes and weights retain their roles.

Single-line text fields use a shared 28px minimum height on desktop and 32px
on touch devices, with matching adjacent buttons. Inspector text areas share
the same padding and line spacing, start at two or three lines, and grow with
their content. Larger interface fonts can increase control heights.

## Default settings

**Settings → Reset all settings** restores the browser preferences below in
place, including both light and dark diagram colours. It keeps the document,
unsaved edits, Undo history, live runtime and trace contents. The chart's direction
and parallel-region arrangements belong to the document and are preserved.

| Setting | Default |
| --- | --- |
| Colour mode | System (follows the device) |
| Interface font size / weight | 100% / Medium (500) |
| Workspace view / side panel | Split / Inspector |
| Split arrangement | Source beside diagram |
| Source width when beside / height when stacked | 38% / 36% |
| Side-panel width | Responsive: 320px or 264px; constrained to fit the window |
| Horizontal / vertical diagram spacing | 50% / 50% |
| Post-compaction | Off |
| Transition label placement | Middle layer |
| State and transition order | Automatic |
| Self-loop clearance | 10px |
| State placement | Favor straight arrows |
| Layout effort | Normal (7) |
| Nested-state padding | Normal (100%) |
| Transition label side | Automatic |
| Light state / active-state header | `#f5f5f5` / `#e6f3ee` |
| Dark state / active-state header | `#2b343a` / `#203f34` |
| Transition thickness / arrowhead size | 1.3px / 8.5px |
| State border thickness / transition label size | 1.25px / 11px |
| Transition colour / label background | Theme colour / transparent |
| Trace / Output filters | Both enabled |
| Export Transparent / Find Match case | Both disabled |
| Welcome screen | Shown on future visits; Don't show this again unchecked |
| Diagram state folding | Expanded |
| Inspector sections | Open when they contain content; Subchart tools closed |
| Advanced layout panel position | Below its toolbar button |

A new document is named `untitled.xml`, uses SXML 0.2, and starts in its sole
state `s0`, with an empty example-events comment. Without document layout
settings, diagrams flow left to right. Parallel regions stack vertically when
their transitions allow independent arrangement; otherwise they follow the chart direction.
Zoom normally fits the diagram. Font families, field sizing, and diagram routing
rules are built-in defaults rather than user preferences.

## Navigation and debugging

On the first visit, a welcome screen introduces SXML Studio as written in
SWI-Prolog and JavaScript and offers **Take the tour** or **Start editing**.
Check **Don’t show this again** to hide it on future visits; leave it unchecked
to see it next time. The choice is saved when closing the screen, including with
Escape. **Settings → Show welcome screen** opens it again, where you can change
that choice. If storage is unavailable, dismissal still works for the current
visit. The tour itself never shows the welcome screen or changes this preference.

**Tour** at the top starts a guided walkthrough in an isolated copy of the
Parallel example, so all 16 steps are always available. Use Next/Back or the
left/right arrow keys. Skip tour or Escape returns to your chart. Your editor,
unsaved changes, Undo history, nested charts, runtime, trace and workspace stay
in the original page. The example never writes recovery data or workspace
preferences; reloading during a tour still recovers your own document.
The Runner steps start the temporary example and send `e`, producing real trace
and printed output. A completion step sends two more events, showing both regions
finishing, `done(p)` and the transition to the top-level final state. The next step
restarts the chart, clearing the trace and showing both regions in their initial
states with event inputs enabled again. A Stop step then ends that run, removes
active-state highlights and restores editing controls, keeping the trace visible.
Going back to earlier runtime steps
replays their stage; editing steps reset the run, and leaving the
tour disposes its engine. Demo filters stay visible without changing your choices.
The floating-toolbar step selects a state, and Region arrangement selects a
parallel state. Descriptions include the same icons as the toolbar. The tour
never starts automatically and can be repeated.

The workspace defaults to side-by-side **Split** view, with 38% for source.
The selected view, split arrangement and sizes, panel width and selected tab
are remembered in this browser.
The canvas toolbar uses SVG icons with tooltips and accessible names; **Diagram**
and **Source** remain available beside the filename.
The transition Inspector puts the target beside the source state and uses one
trigger selector: Event, After (seconds), or Eventless. Guard and Actions are
optional; existing guards and action bodies stay visible. Multiple transition
targets remain editable as space-separated IDs. The full priority list stays
visible above Actions, with arrows for changing the order.
Guard uses a separate addition button and a two-line text area that grows with
its content. Transition lists show the trigger followed by “· to target”; the
source-to-target arrow is reserved for the transition heading.

The source editor has a toolbar for New document, Open and Save document. Open
offers Open document… and an Open example submenu with the 17 hosted examples.
The toolbar uses the same grouped icon controls as the diagram toolbar and the
editor’s background colour. Save diagram is in the diagram toolbar, with SVG and PNG options. The filename
and unsaved-change asterisk appear in the header.
The editor toolbar also has Find and replace, with literal text matching,
previous/next navigation, Match case, Replace and Replace all. Matches wrap
around the document. Replace all is a single undo step. Ctrl/Command+F opens
search; Ctrl+H or Command+Option+F focuses replacement. Return finds the next
match, Shift+Return finds the previous one, and Escape closes the panel.
Format XML indents the XML structure in one undo step, preserving element and
attribute order, CDATA and xml:space="preserve" sections. It removes blank lines
inside statecharts, including separators in Prolog source, while preserving
blank lines in quoted text and comments. It
rewraps the opening description at 60 characters, retaining paragraphs and
leaving one blank line before the XML and between the closing statechart tag and
the following comment. Other comments, including example events
and machine-readable metadata, retain their contents. It leaves malformed XML
unchanged and is disabled while running.

The Inspector groups data, actions and advanced tools into
expandable sections. The right panel contains Inspector, Runner and Settings.
Inspector and Runner share sentence-case section headings and compact form
styling. Collapsible sections use a chevron on the left; action buttons use
text labels, with a lone plus for additions. Prolog fields and event buttons
share one monospace type style. Datamodel and action text areas automatically
grow and shrink to fit their lines, including while typing, without a line cap.
For states and parallel states, the Inspector follows Entry actions, Child
states, Transitions, then Exit actions. Entry and exit actions are optional:
their fields start empty, entering actions creates one element, and clearing
the field removes it. New XML elements follow the same order. Existing repeated
action blocks or other child ordering remain valid and editable.
In Runner, example-event buttons and **Send any event** sit above a permanently
visible **Trace and output** log that fills the remaining panel space. Enter a
concrete Prolog term and click **!** or press Return to send it. Once the
interpreter accepts the event, the field clears and regains focus immediately.
Events, state changes, program output and errors appear live in the log.
The toolbar at the bottom of the panel filters **Trace** and **Output**, including earlier entries. Filter choices are remembered in this browser;
all start visible for new users. Errors always remain visible.
Guard results are shown only for transitions with an explicit guard. It
follows new entries while scrolled to the bottom; **Clear** empties the log.

In portrait tablet layouts the inspector button opens the right-hand panels. Tap outside a panel
or press Escape to close it. Touch devices use larger tool targets.

Compound states can be collapsed from the Inspector. Boundary transitions connect to the collapsed box;
internal transitions are hidden. An active descendant highlights the collapsed
box and adds “active inside”. Collapse is a view choice, reset on file changes,
and never changes the XML or execution semantics.

Transition labels show their source-order number when a state has multiple
handlers. The Inspector explains priority; identical event patterns following
an unconditional handler receive a warning. Arbitrary Prolog pattern overlap
is not inferred. Existing descriptions and diagram notes embedded in XML remain
readable in diagram tooltips and overlays, but the Inspector no longer provides
Description, Notes or Checkpoint controls.

**Duplicate subtree** creates fresh IDs and rewrites internal `initial` and
`to` references; references outside the copied subtree stay external. Prolog
code is copied verbatim: state IDs embedded in goals are not rewritten.
**Move to another parent** previews containment and initial-state changes,
plus validation results, before Apply move. Existing target IDs stay the same;
ancestor event handlers and entry/exit behavior may change. Moving a subtree
recomputes the automatic layout while retaining region arrangements.

Trace records identify the compiled handler and originating actor, including
inline charts with shared state IDs. Guard outcomes come from actual runtime
evaluation; inspection never evaluates them again.

For regression checks, run each `tests/*.cjs` file with Node, and:

```sh
python3 tools/update-runtime.py --verify
python3 -m unittest discover -s tests -p 'test_*.py'
```

```sh
swipl -q -g "load_files(['tests/live-datamodel.pl','tests/studio-runtime.pl']),run_tests,halt"
```

## Maintaining the UI

Stylesheets are loaded in a deliberate cascade: `studio-fonts.css` owns font
families; `studio.css` supplies page and control primitives; `sxml-studio.css`
supplies editor, Inspector and layout components; `studio-tools.css` supplies
event controls and saved notes; `studio-chrome.css` sets the final theme, compact
control sizes and responsive presentation. Tour and welcome styles are scoped
to their dialogs. Keep overrides near the component they affect, and check
desktop, narrow-screen drawers and touch sizing when changing the cascade.

`chart.css` is also fetched for standalone SVG/PNG export. Diagram styles must
remain usable without the surrounding UI stylesheets. Classes generated by
CodeMirror, diagram rendering, the tour and runtime highlights are dynamic;
absence from the initial HTML does not make their styles unused.

Browser preferences are separate from document-owned layout direction and region
arrangements. The reset command must not clear document recovery, source history
or a live runtime. Readers for the former explorer's drafts and legacy XML
metadata intentionally remain so existing work can still be opened.

Event sending acknowledges the worker's macrostep independently of the queued
trace display. Keep the event field ready for the next input without waiting for
all display observations to finish.

## Parts

- `js/sxml-model.js`   parse, validate, edit, serialise
- `js/sxml-diagram.js` layout (ELK layered, hierarchical) and SVG diagram
- `js/app.js`          documents, recovery, editor, inspector, run panel
- `js/studio-model.js` metadata and subtree edits
- `js/studio-tools.js` diagram tools and event palette
- `runtime/`           unchanged swi-wasm-node 0.2.1 at `a22584072088ea62455a0d9ac7e2cc53da64878b`
                       with swipl-wasm 8.2.5. See [runtime provenance and upgrades](runtime/README.md).
                       `examples/shared_db.pl` supplies example 10's application-owned facts.
- `tools/update-runtime.py` imports clean upstream packages and verifies runtime checksums.
- `vendor/elk.bundled.js` elkjs 0.12.1 (EPL-2.0), CodeMirror 5.65.16 (MIT)
- `examples/`          examples 01–17 from trinity-demonstrator

## Known limits

- Changing an action or datamodel in the Inspector re-indents that one block;
  changing a state's type re-prints that state's start and end tags.
- Inside the parent's diagram a nested chart is read-only; open it to edit.
  Only one level of nesting is drawn, and a chart loaded with `src_uri` is
  not. Only traces for the displayed inline level are mapped to the diagram;
  deeper or external charts remain visible as unmapped actor records in the log.

Clicking **Split** opens a small menu: **Stacked** puts the source above the chart,
**Side by side** puts it to its left. The choice is independent of the diagram's
layout direction and is remembered in this browser. Drag the
divider to resize either arrangement. Each arrangement’s split size is remembered
separately across reloads in this browser, as a proportion of the available space.
Settings is available in the side-panel tab.

The right-hand panel width is remembered across reloads in this browser.
Smaller windows temporarily constrain it to leave room for the chart; its
preferred width returns when the window is enlarged.
