import { AfterViewInit, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PostseasonCup, PostseasonCupMatch, TournamentDataService, TournamentScorer, TournamentSummary } from './tournament-data.service';
import { VectorIconComponent } from './vector-icon';

type Zone='A'|'B';
type MatchZone=Zone|'INTERZONAL'|'ALL';
interface Team {id:string;name:string;zone:Zone;logo:string;played:number;won:number;drawn:number;lost:number;gf:number;ga:number;pts:number;slug?:string;}
interface Match {id:string;date:string|null;time?:string|null;round:number;zone:MatchZone;home:string;away:string;homeScore:number|null;awayScore:number|null;venue:string;}
interface Sponsor {id:string;name:string;logo:string;url:string;category:string;}

@Component({selector:'app-landing-page',standalone:true,imports:[CommonModule,FormsModule,RouterLink,VectorIconComponent],templateUrl:'./landing-page.html',styleUrl:'./landing-page.scss'})
export class LandingPage implements OnInit,AfterViewInit,OnDestroy {
  menuOpen=false;activeZone:Zone='A';activeMatchZone:MatchZone='ALL';activeView:'fixture'|'results'='fixture';competitionView:'table'|'cups'='table';activeCupType:'ORO'|'PLATA'='ORO';cupPresentationVisible=false;cupPresentationStarted=false;presentationPaused=false;presentationMuted=false;presentationVolume=.65;presentationScene:'intro'|'trophy'|'match'|'closing'='intro';presentationMatchIndex=0;private presentationTimer?:ReturnType<typeof setTimeout>;private presentationSceneTimer?:ReturnType<typeof setTimeout>;
  activeYear=new Date().getFullYear();availableYears:number[]=[];availableTournaments:TournamentSummary[]=[];activeTournamentId='';activeRound=1;loadingData=false;
  teams:Team[]=[];matches:Match[]=[];rounds:number[]=[];selectedRound=0;sponsors:Sponsor[]=[];postseasonCups:PostseasonCup[]=[];scorers:TournamentScorer[]=[];
  private revealObserver?:IntersectionObserver;
  private upcomingSliderTimer?:ReturnType<typeof setInterval>;
  activeUpcomingIndex=0;
  constructor(private data:TournamentDataService,private cdr:ChangeDetectorRef){}

  async ngOnInit():Promise<void>{
    this.loadingData=true;this.cdr.markForCheck();
    try{
      if(!this.data.isConfigured){this.availableYears=[this.activeYear];return;}
      this.availableYears=await this.data.getYears();
      if(!this.availableYears.length)this.availableYears=[this.activeYear];
      const currentYear=new Date().getFullYear();this.activeYear=this.availableYears.includes(currentYear)?currentYear:this.availableYears[0];
      this.availableTournaments=await this.data.getTournaments();
      const first=this.tournamentsForYear(this.activeYear)[0];
      if(first)await this.loadTournament(first.id);else this.clearTournament();
    }catch{this.clearTournament();}
    finally{this.loadingData=false;this.cdr.markForCheck();}
  }
  ngAfterViewInit():void{
    if(!('IntersectionObserver'in window))return;
    this.revealObserver=new IntersectionObserver(entries=>entries.forEach(entry=>{
      if(entry.isIntersecting){entry.target.classList.add('is-visible');this.revealObserver?.unobserve(entry.target);}
    }),{threshold:.12});
    this.observeRevealElements();
  }
  ngOnDestroy():void{this.revealObserver?.disconnect();if(this.upcomingSliderTimer)clearInterval(this.upcomingSliderTimer);this.closeCupPresentation();}
  private observeRevealElements():void{
    if(!this.revealObserver)return;
      document.querySelectorAll('.intro-top,.intro-body,.stat-strip,.teams-content>.eyebrow,.teams-title-row,.teams-footer,.sponsors-heading,.sponsor-card,.competition-head,.standings-card,.fixtures-card,.scorers-heading,.scorer-feature,.next-content,.quote-section blockquote').forEach((el,i)=>{
      if(el.classList.contains('is-visible'))return;
      el.classList.add('reveal-on-scroll');(el as HTMLElement).style.setProperty('--reveal-delay',`${Math.min(i%4,3)*65}ms`);this.revealObserver?.observe(el);
    });
  }
  get zoneTeams():Team[]{return this.teams.filter(t=>t.zone===this.activeZone).sort((a,b)=>b.pts-a.pts||(b.gf-b.ga)-(a.gf-a.ga)||b.gf-a.gf||a.name.localeCompare(b.name));}
  get visibleMatches():Match[]{return this.matches.filter(m=>(this.activeMatchZone==='ALL'||m.zone===this.activeMatchZone)&&(this.selectedRound===0||m.round===this.selectedRound)&&(this.activeView==='results'?m.homeScore!==null:m.homeScore===null)).sort((a,b)=>`${a.date||'9999'} ${a.time||''}`.localeCompare(`${b.date||'9999'} ${b.time||''}`));}
  get completedCount():number{return this.matches.filter(m=>m.homeScore!==null).length;}
  private matchComplete(match:Match):boolean{return match.homeScore!==null&&match.awayScore!==null;}
  private matchPending(match:Match):boolean{return !this.matchComplete(match);}
  private localToday():string{const now=new Date();return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;}
  private matchDay(match:Match):string{return match.date?.split('T')[0]||'';}
  private teamCompletedRound(teamId:string,round:number):boolean{return this.matches.some(match=>match.round===round&&(match.home===teamId||match.away===teamId)&&this.matchComplete(match));}
  get upcomingMatches():Match[]{
    const pending=this.matches.filter(match=>this.matchPending(match));if(!pending.length)return [];
    const today=this.localToday();const rounds=[...new Set(pending.map(match=>match.round))].sort((a,b)=>a-b);
    const configuredRound=Math.max(1,this.activeRound||1);const scheduledRound=rounds.find(round=>pending.some(match=>match.round===round&&(!this.matchDay(match)||this.matchDay(match)>=today)))??rounds[0];const activeRound=rounds.includes(configuredRound)?configuredRound:scheduledRound;
    // Las fechas anteriores siempre conservan sus partidos pendientes: pueden ser aplazados
    // con fecha nueva o todavía no tener día confirmado.
    const overduePending=pending.filter(match=>match.round<activeRound);
    const selected=pending.filter(match=>match.round===activeRound||overduePending.includes(match)||(match.round>activeRound&&this.teamCompletedRound(match.home,match.round-1)&&this.teamCompletedRound(match.away,match.round-1)));
    return selected.sort((a,b)=>a.round-b.round||this.matchDay(a).localeCompare(this.matchDay(b))||(a.time||'').localeCompare(b.time||''));
  }
  get currentUpcomingMatch():Match|undefined{return this.upcomingMatches[this.activeUpcomingIndex];}
  private resetUpcomingSlider():void{if(this.upcomingSliderTimer)clearInterval(this.upcomingSliderTimer);this.activeUpcomingIndex=0;if(this.upcomingMatches.length>1)this.upcomingSliderTimer=setInterval(()=>this.moveUpcomingMatch(1),6000);}
  get safeUpcomingIndex():number{return Math.min(this.activeUpcomingIndex,Math.max(0,this.upcomingMatches.length-1));}
  moveUpcomingMatch(direction:number,fromTimer=false):void{const total=this.upcomingMatches.length;if(total<2)return;this.activeUpcomingIndex=(this.safeUpcomingIndex+direction+total)%total;if(!fromTimer){if(this.upcomingSliderTimer)clearInterval(this.upcomingSliderTimer);this.upcomingSliderTimer=setInterval(()=>this.moveUpcomingMatch(1,true),6000);}this.cdr.markForCheck();}
  team(id:string):Team|undefined{return this.teams.find(t=>t.id===id);}
  get selectedCup():PostseasonCup|undefined{return this.postseasonCups.find(cup=>cup.type===this.activeCupType);}
  get presentationMatches():PostseasonCupMatch[]{return this.selectedCup?this.cupRoundMatches(this.selectedCup,1):[];}
  presentationZone(teamId:string|undefined):string{return this.selectedCup?.entries.find(entry=>entry.teamId===teamId)?.zone||'';}
  cupRoundMatches(cup:PostseasonCup,round:number):PostseasonCupMatch[]{return cup.matches.filter(match=>match.roundNumber===round).sort((a,b)=>a.matchNumber-b.matchNumber);}
  cupSideMatches(cup:PostseasonCup,round:number,side:'left'|'right'):PostseasonCupMatch[]{const matches=this.cupRoundMatches(cup,round);if(round===1){const left=matches.filter(match=>{const homeSeed=cup.entries.find(entry=>entry.teamId===match.homeTeamId)?.seed||99;const awaySeed=cup.entries.find(entry=>entry.teamId===match.awayTeamId)?.seed||99;return Math.min(homeSeed,awaySeed)<=4;});const right=matches.filter(match=>!left.includes(match));return side==='left'?left:right;}return side==='left'?matches.slice(0,1):matches.slice(1,2);}
  cupFinal(cup:PostseasonCup):PostseasonCupMatch|undefined{return this.cupRoundMatches(cup,3)[0];}
  setCompetitionView(view:'table'|'cups'):void{this.competitionView=view;if(view==='cups'&&!this.selectedCup)this.activeCupType=this.postseasonCups[0]?.type==='PLATA'?'PLATA':'ORO';}
  openCupPresentation():void{if(!this.selectedCup)return;this.cupPresentationVisible=true;this.cupPresentationStarted=false;if(typeof document!=='undefined')document.body.style.overflow='hidden';}
  startCupPresentation():void{this.cupPresentationStarted=true;this.presentationPaused=false;this.presentationScene='intro';this.presentationMatchIndex=0;this.playCupSound();this.clearPresentationTimers();this.presentationTimer=setTimeout(()=>this.closeCupPresentation(),22000);this.presentationSceneTimer=setTimeout(()=>this.showPresentationTrophy(),2600);}
  private showPresentationTrophy():void{if(this.presentationPaused)return;this.presentationScene='trophy';this.playImpactSound(196);this.cdr.markForCheck();this.presentationSceneTimer=setTimeout(()=>this.showPresentationMatch(),3000);}
  private showPresentationMatch():void{if(this.presentationPaused)return;if(!this.presentationMatches.length){this.presentationScene='closing';this.playImpactSound(392);this.cdr.markForCheck();return;}this.presentationScene='match';this.playImpactSound(247);this.cdr.markForCheck();this.presentationSceneTimer=setTimeout(()=>this.nextPresentationMatch(true),3600);}
  nextPresentationMatch(auto=false):void{if(!this.presentationMatches.length)return;if(!auto&&this.presentationSceneTimer)clearTimeout(this.presentationSceneTimer);if(this.presentationMatchIndex>=this.presentationMatches.length-1){this.presentationScene='closing';this.playImpactSound(440);this.cdr.markForCheck();return;}this.presentationMatchIndex+=1;this.presentationScene='match';this.playImpactSound(294+this.presentationMatchIndex*28);this.cdr.markForCheck();if(auto)this.presentationSceneTimer=setTimeout(()=>this.nextPresentationMatch(true),3600);}
  previousPresentationMatch():void{if(this.presentationSceneTimer)clearTimeout(this.presentationSceneTimer);this.presentationMatchIndex=Math.max(0,this.presentationMatchIndex-1);this.presentationScene='match';this.cdr.markForCheck();}
  togglePresentationPause():void{if(!this.cupPresentationStarted)return;this.presentationPaused=!this.presentationPaused;if(this.presentationPaused){if(this.presentationSceneTimer)clearTimeout(this.presentationSceneTimer);}else if(this.presentationScene==='intro')this.presentationSceneTimer=setTimeout(()=>this.showPresentationTrophy(),900);else if(this.presentationScene==='trophy')this.presentationSceneTimer=setTimeout(()=>this.showPresentationMatch(),900);else if(this.presentationScene==='match')this.presentationSceneTimer=setTimeout(()=>this.nextPresentationMatch(true),2200);this.cdr.markForCheck();}
  restartCupPresentation():void{this.cupPresentationStarted=false;this.presentationPaused=false;this.clearPresentationTimers();this.startCupPresentation();}
  togglePresentationMute():void{this.presentationMuted=!this.presentationMuted;}
  setPresentationVolume(value:string|number):void{this.presentationVolume=Math.max(0,Math.min(1,Number(value)));if(this.presentationVolume>0)this.presentationMuted=false;}
  private clearPresentationTimers():void{if(this.presentationTimer)clearTimeout(this.presentationTimer);if(this.presentationSceneTimer)clearTimeout(this.presentationSceneTimer);}
  closeCupPresentation():void{this.cupPresentationVisible=false;this.clearPresentationTimers();if(typeof document!=='undefined')document.body.style.overflow='';this.cdr.markForCheck();}
  skipCupPresentation():void{this.closeCupPresentation();}
  private playImpactSound(frequency:number):void{if(this.presentationMuted||this.presentationVolume<=0)return;try{const AudioCtx=window.AudioContext||(window as any).webkitAudioContext;const ctx=new AudioCtx();const now=ctx.currentTime;const oscillator=ctx.createOscillator();const gain=ctx.createGain();oscillator.type='sawtooth';oscillator.frequency.setValueAtTime(frequency,now);oscillator.frequency.exponentialRampToValueAtTime(frequency*.45,now+.34);gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.2*this.presentationVolume,now+.025);gain.gain.exponentialRampToValueAtTime(.0001,now+.42);oscillator.connect(gain);gain.connect(ctx.destination);oscillator.start(now);oscillator.stop(now+.45);window.setTimeout(()=>ctx.close(),550);}catch{}}
  private playCupSound():void{if(this.presentationMuted||this.presentationVolume<=0)return;try{const AudioCtx=window.AudioContext||(window as any).webkitAudioContext;const ctx=new AudioCtx();const notes=[110,147,196,220,247,294,330,392,440,523];notes.forEach((frequency,index)=>{const oscillator=ctx.createOscillator();const gain=ctx.createGain();const start=index*.42;oscillator.type=index%3===0?'triangle':'sine';oscillator.frequency.value=frequency;gain.gain.setValueAtTime(.0001,ctx.currentTime+start);gain.gain.exponentialRampToValueAtTime((index>7?.11:.045)*this.presentationVolume,ctx.currentTime+start+.04);gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+start+.34);oscillator.connect(gain);gain.connect(ctx.destination);oscillator.start(ctx.currentTime+start);oscillator.stop(ctx.currentTime+start+.38);});window.setTimeout(()=>ctx.close(),4700);}catch{}}
  cupRoundName(round:number):string{return round===1?'CUARTOS':round===2?'SEMIFINAL':'FINAL';}
  cupWinner(match:PostseasonCupMatch):string{if(match.homeScore===null||match.awayScore===null)return '';if(match.homeScore===match.awayScore)return match.winnerTeamId?this.team(match.winnerTeamId)?.name||'Ganador a confirmar':'Ganador por penales a confirmar';return this.team(match.homeScore>match.awayScore?match.homeTeamId:match.awayTeamId)?.name||'Ganador';}
  tournamentsForYear(year:number):TournamentSummary[]{return this.availableTournaments.filter(t=>t.year===Number(year)).sort((a,b)=>a.edition-b.edition);}
  async selectYear(year:number):Promise<void>{this.activeYear=Number(year);const first=this.tournamentsForYear(this.activeYear)[0];if(first)await this.loadTournament(first.id);else this.clearTournament();}
  async loadTournament(id:string):Promise<void>{
    const tournament=this.availableTournaments.find(t=>t.id===id);if(!tournament)return;
    this.activeYear=tournament.year;this.activeTournamentId=tournament.id;this.loadingData=true;this.cdr.markForCheck();
    try{this.activeRound=Math.max(1,tournament.activeRound||1);const data=await this.data.loadTournament(id);this.teams=data.teams;this.matches=data.matches;this.sponsors=data.sponsors;this.refreshRounds();this.selectedRound=0;this.activeMatchZone='ALL';this.resetUpcomingSlider();try{this.postseasonCups=await this.data.loadPostseasonCups(id);this.competitionView=this.postseasonCups.length?'cups':'table';this.activeCupType=this.postseasonCups.some(cup=>cup.type==='ORO')?'ORO':'PLATA';}catch{this.postseasonCups=[];this.competitionView='table';}try{this.scorers=await this.data.loadTournamentScorers(id);}catch{this.scorers=[];}}
    catch{this.clearTournament();}
    finally{this.loadingData=false;this.cdr.markForCheck();requestAnimationFrame(()=>this.observeRevealElements());}
  }
  private clearTournament():void{this.activeTournamentId='';this.teams=[];this.matches=[];this.sponsors=[];this.postseasonCups=[];this.scorers=[];this.selectedRound=0;this.activeMatchZone='ALL';this.resetUpcomingSlider();this.refreshRounds();this.cdr.markForCheck();}
  private refreshRounds():void{this.rounds=[...new Set(this.matches.map(m=>m.round))].sort((a,b)=>a-b);if(this.selectedRound!==0&&!this.rounds.includes(this.selectedRound))this.selectedRound=0;}
  moveSponsorCarousel(direction:number):void{document.querySelector('.sponsor-track')?.scrollBy({left:direction*300,behavior:'smooth'});}
  scrollToSection(event:Event,id:string):void{event.preventDefault();this.menuOpen=false;history.replaceState(null,'',`#${id}`);document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'});}
  logoFallback(event:Event):void{(event.target as HTMLImageElement).style.display='none';}
  roundLabel(round:number):string{return `Fecha ${String(round).padStart(2,'0')}`;}
  formatDate(date:string|null):string{if(!date)return 'Día a confirmar';const day=date.split('T')[0];return new Intl.DateTimeFormat('es-AR',{weekday:'short',day:'2-digit',month:'short'}).format(new Date(`${day}T12:00:00`));}
  formatTime(time:string|null|undefined,date?:string|null):string{const value=time||date?.split('T')[1]?.slice(0,5);return value?value.slice(0,5):'Hora a confirmar';}
  showMatch(match:Match):void{this.activeZone=this.team(match.home)?.zone||'A';this.activeMatchZone=match.zone;this.selectedRound=match.round;this.activeView='fixture';document.getElementById('fixture')?.scrollIntoView({behavior:'smooth'});}
}
