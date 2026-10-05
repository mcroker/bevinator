/* The web build: one window on the match clock, pitch-side or after the
   match, with the tagging tabs, Review, Maps and Stats. Any number of its
   windows can be open on one match (session/web.ts). */

import { state } from '../state';
import { useStore } from './hooks';
import { Header, ResumeNote, Scorebar, ShareBar, Tabs, TimeBar, UndoBar } from './Top';
import { AttackPanel, DefencePanel, ScoringPanel, SetPiecePanel } from './TagPanels';
import { ReviewPanel } from './Review';
import { MapsPanel } from './Maps';
import { StatsPanel } from './Stats';
import { openReview } from '../review';
import { setTab } from '../tagging';

/** The mode classes the stylesheet keys off. */
export const modeClasses = () =>
  (state.tagMode === 'detailed' ? ' detailed' : '')+(state.workflow === 'reduced' ? ' reduced-flow' : '')+(state.currentHalf === 'all' ? ' viewonly' : '');

export function WebApp(){
  useStore();
  const edit = (id: string) => { openReview(id); setTab('review'); };
  return <>
    <div className={'app'+modeClasses()}>
      <Header/>
      <ResumeNote/>
      <ShareBar/>
      <div className="topstrip"><Scorebar/><TimeBar/></div>
      <div className="viewnote">Match view — showing H1 and H2 combined. Tagging is disabled here because every event has to belong to a half; switch back to H1 or H2 to carry on tagging.</div>
      <Tabs/>
      <DefencePanel active={state.tab === 'defence'}/>
      <AttackPanel active={state.tab === 'attack'}/>
      <SetPiecePanel active={state.tab === 'setpiece'}/>
      <ScoringPanel active={state.tab === 'scoring'}/>
      <ReviewPanel active={state.tab === 'review'}/>
      <MapsPanel active={state.tab === 'maps'}/>
      <StatsPanel active={state.tab === 'stats'} onEdit={edit}/>
    </div>
    <UndoBar/>
  </>;
}
