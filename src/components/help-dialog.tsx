"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PhoneAiSetupSteps } from "./phone-ai-setup-steps";

/**
 * Help and About, in one place.
 *
 * The help text describes the controls that are actually on screen: importing,
 * reviewing, cooking, scaling and shopping, backups, and the two Android-only
 * extras. The About tab carries the version, where the data lives, and the
 * credits the footnote already gives.
 */
export function HelpDialog({ open, onOpenChange, nativeApp }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nativeApp: boolean;
}) {
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="modal">
    <DialogHeader>
      <DialogTitle>Help &amp; about</DialogTitle>
      <DialogDescription>How Dishweaver works, and what it does with your recipes.</DialogDescription>
    </DialogHeader>

    <Tabs defaultValue="help" className="help-tabs">
      <TabsList>
        <TabsTrigger value="help">Help</TabsTrigger>
        <TabsTrigger value="about">About</TabsTrigger>
      </TabsList>

      <TabsContent value="help">
        <section className="help-section">
          <h3>Add a recipe</h3>
          <p>Paste a public link into <strong>What are we cooking?</strong> and press <strong>Import recipe</strong>. Instagram, TikTok, Facebook and most recipe websites are read on this phone.</p>
          <ul>
            <li>A post with no written recipe can be read from its own audio or its printed text, when the source offers that.</li>
            <li>Already have the words? Use <strong>Add recipe</strong> for a caption or transcript.</li>
            <li>Have a photo? Use <strong>Read recipe image</strong> to take a photo of a printed recipe with <strong>Take photo</strong>, or choose up to six photos or screenshots.</li>
            <li>Have a video? Use <strong>Read video text</strong> for up to five minutes of on-screen text. After the scan, choose a recipe photo from three frames; frames with less text come first.</li>
            <li>A page that lists several recipes opens a chooser; pick the one you want.</li>
          </ul>
        </section>

        <section className="help-section">
          <h3>Check it, then save</h3>
          <p>Check the name, servings, time, ingredients and instructions. A warning means something couldn&apos;t be read, so correct it before saving.</p>
          <ul>
            <li>Nothing is added to your cookbook until you press <strong>Save recipe</strong>; Cancel discards the draft.</li>
            <li><strong>Partial extraction</strong> means the source was cut short or only partly readable. Compare it with the creator&apos;s original.</li>
            <li>Saving a link that is already saved updates that recipe and keeps your favourite, rating, notes and cook history. <strong>Save as a copy</strong> adds a second one instead.</li>
          </ul>
        </section>

        <section className="help-section">
          <h3>Cook and time it</h3>
          <ul>
            <li>Open a recipe and press <strong>Start cooking</strong> for one step at a time, with the ingredient list and the screen kept awake.</li>
            <li>A step that names a time offers a matching timer. It beeps and buzzes when it finishes.</li>
            <li><strong>Mark as cooked</strong> records the cook; <strong>Undo</strong> in the recipe takes it back.</li>
          </ul>
        </section>

        <section className="help-section">
          <h3>Scale and shop</h3>
          <ul>
            <li>½× / 1× / 2× / 3× scales the ingredients shown in the recipe.</li>
            <li><strong>Shopping list</strong> adds that recipe&apos;s ingredients at the amount chosen.</li>
            <li>The basket in the header holds the list. Tick items off, clear the ticked ones, clear all, or share the list. It stays on this phone between launches.</li>
          </ul>
        </section>

        <section className="help-section">
          <h3>Find and keep</h3>
          <ul>
            <li>Favourite a recipe with the heart, rate it from one to five stars, and keep <strong>Notes</strong> on what you changed.</li>
            <li>Search matches names, ingredients and creators; the tabs filter by where a recipe came from; the menu sorts them.</li>
            <li><strong>Categories</strong> group recipes: choose one when you save a recipe, pick one in the category menu above the list, add one with <strong>New category</strong>, and open a recipe to move it. A recipe with no category is in Miscellaneous.</li>
            <li><strong>Back up cookbook</strong> (download icon) saves one file with every recipe. <strong>Restore cookbook</strong> (upload icon) adds recipes back and keeps the ones you already have. Uninstalling Dishweaver erases the cookbook, so keep the backup file somewhere safe.</li>
            <li>The line under <strong>Your cookbook</strong> shows the last backup time. Dishweaver reminds you when a backup is due (every 14 days) and shows <strong>Not now</strong> to wait a week.</li>
          </ul>
        </section>

        {nativeApp ? <section className="help-section">
          <h3>Family Command Center</h3>
          <p>Pair once with your household server and the cookbook keeps itself in step.</p>
          <ul>
            <li>Scan the pairing QR, or type the six-digit code and the address shown on that screen.</li>
            <li>The line under <strong>Your cookbook</strong> shows the last sync, or why it stopped. Changes wait on the phone and send when it can.</li>
            <li>If a recipe changed in both places, choose <strong>Keep mine</strong> or <strong>Use theirs</strong>.</li>
            <li><strong>Change server address</strong> keeps the pairing and any unsent changes; <strong>Stop syncing</strong> leaves the recipes here.</li>
            <li>Synced recipes are saved on your household server as a second copy. Ratings and cook history stay on this phone, so export a backup file too. The pairing token is kept in Android Keystore-backed storage, not in WebView storage.</li>
          </ul>
        </section> : null}

        {nativeApp ? <section className="help-section">
          <h3>Phone AI</h3>
          <p>Optional Gemini Nano or the downloadable Qwen fallback analyzes recipe text on this phone, including missing details supported by the source and run-together ingredient lists. There is no cloud AI fallback.</p>
          <PhoneAiSetupSteps />
          <ul>
            <li>Caption parsing, bundled image/video text recognition and your saved cookbook work without Nano. Downloading a model cannot unlock blocked media or supply missing source facts.</li>
            <li><strong>Speech recognition</strong> has separate readiness checks. Use <strong>Check speech</strong>, then download an offered Advanced or Basic speech model if needed. Nano being ready does not mean speech is ready.</li>
            <li>Once the required models are ready, processing available content runs locally. Getting a new online post or downloading model data still needs internet.</li>
          </ul>
        </section> : null}

        <section className="help-section">
          <h3>If something doesn&apos;t work</h3>
          <ul>
            <li>A link that needs a login, or a private post, can&apos;t be read. Paste its caption with <strong>Add recipe</strong> instead.</li>
            <li>A post&apos;s audio may be refused even when its caption works; the rest of the recipe still imports.</li>
            <li>Transcribing audio asks Android for audio access because Google&apos;s speech engine requires it for a file. That import path does not record the microphone. Optional Voice &amp; speech dictation records only after Start recording and requires reviewed insertion. If speech isn&apos;t available, captions and printed text still import.</li>
            <li>The Family Command Center QR scanner and <strong>Take photo</strong> may ask for camera access. You can deny it, choose an image from files, and type the pairing code instead.</li>
            <li>Saved entries Dishweaver can&apos;t read are hidden behind a notice. <strong>Review and delete</strong> clears only those.</li>
          </ul>
        </section>
      </TabsContent>

      <TabsContent value="about">
        <section className="help-section">
          <p className="brand-tagline">Find it anywhere. Cook it at home.</p>
          <p>Dishweaver (formerly Reelcipe) turns a link, a photo, a video or a pasted caption into a recipe you can cook from, and keeps it in a cookbook on this phone.</p>
          <dl className="about-facts">
            <dt>Version</dt><dd>{__APP_VERSION__}</dd>
            <dt>Platform</dt><dd>Android only</dd>
            <dt>Package</dt><dd>app.reelcipe.cookbook</dd>
            <dt>Recipes</dt><dd>Stored on this device</dd>
            <dt>Account</dt><dd>Not required</dd>
            <dt>Offline</dt><dd>Saved recipes open without a connection</dd>
            <dt>Network</dt><dd>Online imports, model setup, SDK diagnostics, and Family Command Center if you pair it</dd>
          </dl>
        </section>

        <section className="help-section">
          <h3>Your data</h3>
          <p>Recipe AI, text recognition and speech processing run on the phone, without a hosted AI service or required account/subscription. Sharing exports what you choose; pairing Family Command Center enables recipe sync with your household server. Online imports contact the source platform, and Google&apos;s SDKs may send diagnostic and usage metadata. Local processing does not mean zero network traffic. See <a href="https://developers.google.com/ml-kit/android-data-disclosure" target="_blank" rel="noopener noreferrer">Google&apos;s SDK data disclosure<span className="sr-only"> (opens in a new tab)</span></a>. Recipe words and photos belong to their creators; keep and check the original link.</p>
        </section>

        <section className="help-section">
          <h3>Credits</h3>
          <ul>
            <li>Built with React, Vite and Capacitor. Icons by Lucide (ISC licence).</li>
            <li>Qwen2.5-1.5B-Instruct by the Qwen team (Apache 2.0); local runtime llama.cpp (MIT). The full notices are bundled at licenses/Qwen2.5-Apache-2.0.txt and licenses/llama.cpp-MIT.txt in this app.</li>
            <li>Sample photo: <a href="https://commons.wikimedia.org/wiki/File:Spaghetti_aglio_e_olio_(La_Mirada_Restaurant_Richardstra%C3%9Fe_Berlin).jpg" target="_blank" rel="noopener noreferrer">IgorCalzone1 / CC BY-SA 4.0<span className="sr-only"> (opens in a new tab)</span></a>.</li>
            <li>Optional dictation: whisper.cpp and OpenAI Whisper Base English (MIT). <a href="/licenses/whisper.cpp-MIT.txt" target="_blank" rel="noopener noreferrer">Engine notice (opens in a new tab)</a> and <a href="/licenses/Whisper-MIT.txt" target="_blank" rel="noopener noreferrer">model notice (opens in a new tab)</a>. Phone validation is pending.</li>
            <li>Original creators keep the credit for their recipes.</li>
          </ul>
        </section>
      </TabsContent>
    </Tabs>
  </DialogContent></Dialog>;
}
