export const FOUNDER_YOUTUBE_HREF = "https://www.youtube.com/channel/UCnUQ5eYsmghzhg5KjnMVXeQ";
export const FOUNDER_YOUTUBE_NAME = "Warren Area Society of Paranormal (WASP)";

/** Warm founder note for signed-out visitors evaluating Smash Collab. */
export function FounderBio({ className = "" }: { className?: string }) {
  return (
    <section className={className} aria-labelledby="founder-bio-heading">
      <p className="text-xs font-medium tracking-widest text-accent uppercase">Who built this</p>
      <h2 id="founder-bio-heading" className="mt-2 font-display text-4xl leading-tight">
        Built by a small YouTuber, for small YouTubers
      </h2>
      <div className="mt-5 max-w-3xl space-y-4 text-base leading-relaxed text-cream/80">
        <p>
          I’m Scott Morton (Mr. Fedora), and first and foremost, I’m a small YouTuber. I’ve been making and uploading videos on
          YouTube for over 14 years—long enough to know how hard it is to grow a smaller channel and find other real creators who
          actually want to collaborate.
        </p>
        <p>
          I wear a few other hats too—paranormal investigator, writer, and indie builder—but YouTube is the heart of what I do. I
          built Smash Collab because I wanted a simple, honest place for small creators to meet, swap ideas, and make videos
          together without paywalls, spam, or hoops to jump through.
        </p>
      </div>
      <p className="mt-6">
        <a
          href={FOUNDER_YOUTUBE_HREF}
          target="_blank"
          rel="noopener noreferrer"
          className="press inline-flex min-h-11 items-center rounded-control border border-line px-4 text-sm font-medium text-cream"
        >
          Watch {FOUNDER_YOUTUBE_NAME} on YouTube
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </section>
  );
}
