'use client';

import AudioPlayer from '@/component/audio';

export default function Page() {

  return (
    <main className="container">
      <h1>Native Demo</h1>
      <audio controls>
        <source type="audio/ogg; codecs=opus"
          src="https://private-cdns.maiquyen.name.vn/audio/test.opus" />
      </audio>
      <h1>🎧 Next.js Opus Stream Demo</h1>
      <AudioPlayer />
    </main>
  );
}
