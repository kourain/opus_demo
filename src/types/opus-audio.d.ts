import type OpusAudioElement from '../component/html/opus-audio';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'opus-audio': React.DetailedHTMLProps<
        React.HTMLAttributes<OpusAudioElement> & {
          src?: string;
          controls?: boolean;
          autoplay?: boolean;
          volume?: number;
        },
        OpusAudioElement
      >;
    }
  }
}
