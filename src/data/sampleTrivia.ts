import type { TriviaQuestion, VideoSource } from '../types/trivia';

export const DEMO_VIDEO_SOURCE: VideoSource = {
  type: 'demo',
  id: 'tuborg-nepal-demo',
  title: 'Tuborg Nepal — Sample Campaign Video',
  url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
};

export const DEMO_QUESTIONS: TriviaQuestion[] = [
  {
    id: 'tuborg-q1',
    timestamp: 1,
    question: 'What is Tuborg globally & in Nepal famously associated with?',
    options: [
      'Live music, festivals & Open to More',
      'Winter mountaineering gear',
      'Desktop office software',
      'Home furniture',
    ],
    correctIndex: 0,
    explanation:
      'Tuborg Nepal has a long-standing connection with live music, concerts, and the "Open to More" campaign spirit.',
  },
  {
    id: 'tuborg-q2',
    timestamp: 3,
    question: 'In what year was Tuborg originally founded in Copenhagen?',
    options: ['1925', '1873', '1960', '1990'],
    correctIndex: 1,
    explanation:
      'Tuborg Brewery was founded in Hellerup, north of Copenhagen, Denmark in 1873.',
  },
];

export const DEFAULT_CUSTOM_QUESTIONS: TriviaQuestion[] = [
  {
    id: 'tuborg-custom-1',
    timestamp: 5,
    question: 'Tuborg Nepal Trivia: Did you spot the key moment in the video above?',
    options: [
      'Option A — Edit this in the Questions tab below',
      'Option B — Correct sample answer',
      'Option C',
      'Option D',
    ],
    correctIndex: 1,
    explanation:
      'Open the Questions tab below to customize questions and timestamps for your Tuborg Nepal campaign video.',
  },
];
