/* The web build: one window on the match clock, pitch-side or after the
   match, with the tagging tabs, Review, Maps and Report. Any number of its
   windows can be open on one match (session/web.ts). */

import { state } from '../state';
import { capture } from '../workflow';
import { useStore } from './hooks';
import { Header, Scorebar, Tabs, TimeBar, UndoBar } from './Top';
import { AttackPanel, DefencePanel, ScoringPanel, SetPiecePanel } from './TagPanels';
import { ReviewPanel } from './Review';
import { MapsPanel } from './Maps';
import { ReportPanel } from './Report';
import { openWindow } from '../session/web';
import { openReview } from '../review';
import { setTab } from '../tagging';
import { MatchBar } from './Matches';

/** The mode classes the stylesheet keys off. */
export const modeClasses = () =>
  (state.tagMode === 'detailed' ? ' detailed' : '')+(capture().passes.includes('track') ? '' : ' no-trace')+(state.currentHalf === 'all' ? ' viewonly' : '');

export function WebApp(){
  useStore();
  const edit = (id: string) => { openReview(id); setTab('review'); };
  return <>
    <div className={'app'+modeClasses()}>
      <Header/>
      <MatchBar/>
      <div className="topstrip"><Scorebar/><TimeBar/></div>
      <div className="viewnote">Match view — showing H1 and H2 combined. Tagging is disabled here because every event has to belong to a half; switch back to H1 or H2 to carry on tagging.</div>
      <Tabs/>
      <DefencePanel active={state.tab === 'defence'}/>
      <AttackPanel active={state.tab === 'attack'}/>
      <SetPiecePanel active={state.tab === 'setpiece'}/>
      <ScoringPanel active={state.tab === 'scoring'}/>
      <ReviewPanel active={state.tab === 'review'}/>
      <MapsPanel active={state.tab === 'maps'}/>
      <ReportPanel active={state.tab === 'stats'} onEdit={edit} popOut={() => openWindow('stats')}/>
    </div>
    <UndoBar/>
  </>;
}
