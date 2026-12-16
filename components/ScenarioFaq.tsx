'use client';

import { ChevronDown } from 'lucide-react';
import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

const questions = [
  {
    "question": "How long does a session last?",
    "answer": "Each session ends after 10 minutes. Start a new session to continue."
  },
  {
    "question": "How do I start?",
    "answer": "Choose Talk to a service advisor and allow microphone access. Speak in English or choose Use without voice."
  },
  {
    "question": "What should I say?",
    "answer": "My 2023 Mazda CX-5 has a low washer fluid warning. What does the manual say?"
  },
  {
    "question": "Can I correct a detail?",
    "answer": "Yes. Change the car, service or opening before confirming. Review the new details before booking."
  },
  {
    "question": "What happens to my request?",
    "answer": "The shop is fictional. Confirming can create a real Cal.com appointment when enabled. If the result is unresolved, check with the shop before trying again."
  }
];

export function ScenarioFaq() {
  return (
    <DialogContent className="demo-inspector demo-faq-drawer">
      <DialogHeader className="demo-faq-heading">
        <DialogTitle>Frequently asked questions</DialogTitle>
        <DialogDescription>How to get started, what to ask, and what to expect.</DialogDescription>
      </DialogHeader>
      <div className="demo-faq-list">
        {questions.map(({ question, answer }) => (
          <details className="demo-faq-item" key={question}>
            <summary>
              <span>{question}</span>
              <ChevronDown className="demo-faq-chevron" size={16} aria-hidden="true" />
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
    </DialogContent>
  );
}
