import { createContext, useContext, type ComponentProps } from 'react';
import type { Language } from '../types';
import { icons, messages } from './messages';
import type { Label } from './feedbackApi';

export const FeedbackLanguage = createContext<Language>('en');
export const useLabels = () => messages[useContext(FeedbackLanguage)];

type IconName = keyof typeof icons;
export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  );
}

type ActionProps = ComponentProps<'button'> & { action: string; label: Label; icon?: IconName };
export function Action({ action, label, icon, ...props }: ActionProps) {
  const labels = useLabels();
  return (
    <button type="button" className={'feedback-' + action} {...props}>
      {icon && <Icon name={icon} />}
      <span>{labels[label]}</span>
    </button>
  );
}
