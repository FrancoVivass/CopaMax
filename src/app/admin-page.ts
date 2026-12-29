import { CommonModule } from '@angular/common';
import { VectorIconComponent } from './vector-icon';
import { ChangeDetectorRef, Component, HostListener, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SupabaseAuthService } from './supabase-auth.service';
import { PostseasonCup, PostseasonCupMatch, PostseasonCupType, TeamOwnerCredentials, TournamentDataService, TournamentMatch, TournamentMatchZone, TournamentPlayer, TournamentScorer, TournamentSponsor, TournamentSummary, TournamentTeam, TournamentZone } from './tournament-data.service';

type Team = TournamentTeam;
type Player = TournamentPlayer;
type Match = TournamentMatch;
type Sponsor = TournamentSponsor;
type Zone = TournamentZone;
type AdminModal='season'|'delete-season'|'delete-item'|'team'|'scorer-add'|'scorer-edit'|'player'|'sponsor'|'match'|'cups'|'owner'|'export-standings'|null;
type DeleteTarget={kind:'season'|'scorer'|'player'|'sponsor'|'match'|'cup-match'|'cup-team';id:string};
type ExportSponsorSlot={label:string;sponsorId:string;imageUrl:string;dataUrl:string;fileName:string};

@Component({selector:'app-admin-page',standalone:true,imports:[CommonModule,FormsModule,VectorIconComponent],templateUrl:'./admin-page.html',styleUrl:'./admin-page.scss'})
export class AdminPage implements OnInit {
  activeModal:AdminModal=null;
  deleteTarget:DeleteTarget|null=null;
  editingScorer:TournamentScorer|null=null;
  scorerEditForm={goals:0};
  modalBusy=false;
  email=''; password=''; loginError=''; loginBusy=false; authenticated=false; checkingSession=true; toast='';
  dashboardError=''; loadingData=false; activeYear=2026; availableYears:number[]=[]; availableTournaments:TournamentSummary[]=[]; activeTournamentId=''; activeRoundCount=18; activeRound=1; newSeasonYear=new Date().getFullYear(); newTournamentName='';newTournamentRoundCount=18;matchFilterRound:'all'|number='all';
  teamLogoFile:File|null=null; teamLogoPreview=''; savingTeam=false; sponsorLogoFile:File|null=null; sponsorLogoPreview=''; savingSponsor=false;
  teams:Team[]=[]; players:Player[]=[]; matches:Match[]=[]; sponsors:Sponsor[]=[]; rounds:number[]=[]; editingId='';
  teamForm={name:'',zone:'A' as Zone,logo:''}; playerForm={teamId:'',name:'',number:'' as number|''};editingPlayer:Player|null=null;playerPhotoFile:File|null=null;playerPhotoPreview='';savingPlayer=false;
  sponsorForm={name:'',logo:'',url:'',category:'SPONSOR OFICIAL'};
  ownerForm={teamId:'',email:''};ownerBusy=false;ownerCredentials:TeamOwnerCredentials|null=null;
  postseasonCups:PostseasonCup[]=[];cupTypes:PostseasonCupType[]=['ORO','PLATA'];customCupName='';cupTeamToAdd:Record<string,string>={};cupMatchEdit:Record<string,string>={};
  scorers:TournamentScorer[]=[];scorerGoalEdits:Record<string,number>={};scorerForm={teamId:'',playerId:'',playerName:'',goals:0};
  scorerListSearch='';
  scorerError='';
  exportZoneScope:'A'|'B'|'both'|'top5-each'='A';exportType:'standings'|'scorers'|'clean-sheets'|'stats'|'attack'|'defense'|'wins'|'points'='standings';exportPreview='';exportBusy=false;private exportRenderId=0;
  exportSponsorSlots:ExportSponsorSlot[]=[{label:'Superior izquierdo',sponsorId:'',imageUrl:'',dataUrl:'',fileName:''},{label:'Superior derecho',sponsorId:'',imageUrl:'',dataUrl:'',fileName:''},{label:'Inferior izquierdo',sponsorId:'',imageUrl:'',dataUrl:'',fileName:''},{label:'Inferior centro',sponsorId:'',imageUrl:'',dataUrl:'',fileName:''},{label:'Inferior derecho',sponsorId:'',imageUrl:'',dataUrl:'',fileName:''}];
  cupMatchForms:Record<string,{roundNumber:number;matchNumber:number;homeTeamId:string;awayTeamId:string;homeScore:number|'';awayScore:number|'';winnerTeamId:string;date:string;time:string;venue:string}>={};
  matchForm={date:'',time:'',round:1,zone:'A' as TournamentMatchZone,home:'',away:'',homeScore:'' as number|'',awayScore:'' as number|'',venue:''};
  constructor(public auth:SupabaseAuthService,private data:TournamentDataService,private cdr:ChangeDetectorRef){}

  openModal(modal:Exclude<AdminModal,null>):void{this.dashboardError='';this.scorerError='';this.activeModal=modal;if(modal==='scorer-add')this.scorerForm={teamId:'',playerId:'',playerName:'',goals:0};if(modal==='owner')this.ownerCredentials=null;if(modal==='match'&&!this.editingId)this.resetMatch();}
  askDelete(target:DeleteTarget):void{this.deleteTarget=target;this.openModal(target.kind==='season'?'delete-season':'delete-item');}
  get deletePrompt():string{const d=this.deleteTarget;if(!d)return '';if(d.kind==='season'){const t=this.availableTournaments.find(x=>x.id===this.activeTournamentId);return `Se eliminará ${t?.name||'este torneo'} con sus equipos, planteles, partidos y sponsors. Esta acción no se puede deshacer.`;}const names:Record<Exclude<DeleteTarget['kind'],'season'>,string>={scorer:this.scorers.find(x=>x.id===d.id)?.playerName||'este goleador',player:this.players.find(x=>x.id===d.id)?.name||'este jugador',sponsor:this.sponsors.find(x=>x.id===d.id)?.name||'este sponsor',match:'este partido', 'cup-match':'este cruce','cup-team':'este equipo clasificado'};return `Se eliminará ${names[d.kind]}. Esta acción no se puede deshacer.`;}
  async confirmDelete():Promise<void>{const target=this.deleteTarget;if(!target)return;this.modalBusy=true;try{switch(target.kind){case'season':await this.performDeleteTournament();break;case'scorer':await this.deleteScorer(target.id);break;case'player':await this.deletePlayer(target.id);break;case'sponsor':await this.deleteSponsor(target.id);break;case'match':await this.deleteMatch(target.id);break;case'cup-match':await this.deleteCupMatch(target.id);break;case'cup-team':await this.removeCupTeam(target.id);break;}this.activeModal=null;this.deleteTarget=null;}finally{this.modalBusy=false;}}
  closeModal():void{if(this.modalBusy||this.savingPlayer)return;if(this.activeModal==='match')this.resetMatch();this.activeModal=null;this.editingScorer=null;this.editingPlayer=null;this.clearPlayerPhotoPreview();this.deleteTarget=null;}
  @HostListener('document:keydown.escape') onEscape():void{if(this.activeModal)this.closeModal();}
  openScorerEdit(scorer:TournamentScorer):void{this.editingScorer=scorer;this.scorerEditForm={goals:scorer.goals};this.openModal('scorer-edit');}

  async ngOnInit():Promise<void>{
    try{
      this.authenticated=await this.withTimeout(this.auth.hasAdminSession(),8000,'La verificación tardó demasiado. Revisá tu conexión e intentá ingresar nuevamente.');
      this.checkingSession=false;
      this.cdr.markForCheck();
      if(this.authenticated){
        this.loadingData=true;
        void this.withTimeout(this.initializeDashboard(),15000,'Supabase no respondió a tiempo. Revisá la conexión y recargá el panel.')
          .catch(error=>{this.dashboardError=this.errorText(error);this.loadingData=false;});
      }
    }catch(error){this.loginError=this.errorText(error);this.checkingSession=false;this.cdr.markForCheck();}
  }
  async initializeDashboard():Promise<void>{
    this.loadingData=true;this.dashboardError='';
    try{
      this.availableYears=await this.data.getYears();
      this.availableTournaments=await this.data.getTournaments();
      const currentYear=new Date().getFullYear();
      this.activeYear=this.availableYears.includes(currentYear)?currentYear:(this.availableYears[0]||currentYear);
      this.newSeasonYear=currentYear;const first=this.tournamentsForYear(this.activeYear)[0];
      if(first){this.activeTournamentId=first.id;this.newTournamentName=`Torneo ${first.edition+1}`;await this.loadTournament(first.id);}
      else {this.activeTournamentId='';this.newTournamentName='Torneo 1';this.clearTournamentData();this.dashboardError=`No hay torneos para ${this.activeYear}. Creá uno desde este panel.`;}
    }catch(error){this.dashboardError=this.errorText(error);}
    finally{this.loadingData=false;this.cdr.markForCheck();}
  }
  get canEditTournament():boolean{return !!this.activeTournamentId&&this.availableTournaments.some(t=>t.id===this.activeTournamentId);}
  get modalTitle():string{return ({season:'Crear torneo', 'delete-season':'Eliminar torneo','delete-item':'Confirmar eliminación',team:'Agregar equipo','scorer-add':'Cargar goles','scorer-edit':'Modificar goles',player:this.editingPlayer?'Editar jugador':'Agregar jugador',sponsor:'Agregar sponsor',match:this.editingId?'Editar partido':'Agregar partido',cups:'Administrar copas',owner:'Acceso de club','export-standings':`Exportar ${this.exportType==='scorers'?'goleadores':this.exportType==='clean-sheets'?'vallas invictas':this.exportType==='stats'?'estadísticas':'tabla de posiciones'} PNG`} as const)[this.activeModal as Exclude<AdminModal,null>]||'';}
  get exportTitle():string{return `Exportar ${this.exportType==='scorers'?'goleadores':this.exportType==='clean-sheets'?'vallas invictas':this.exportType==='stats'?'estadísticas':this.exportType==='attack'?'mejor ataque':this.exportType==='defense'?'valla menos vencida':this.exportType==='wins'?'más victorias':this.exportType==='points'?'más puntos':'tabla de posiciones'} PNG`;}
  get exportScopeLabel():string{return this.exportZoneScope==='A'?'ZONA A':this.exportZoneScope==='B'?'ZONA B':this.exportZoneScope==='both'?'TOP 5 UNIFICADO':'TOP 5 POR ZONA';}
  private rankTeams(teams:Team[]):Team[]{return [...teams].sort((a,b)=>b.pts-a.pts||(b.gf-b.ga)-(a.gf-a.ga)||b.gf-a.gf||a.name.localeCompare(b.name,'es'));}
  private teamsForScope(teams:Team[],limit?:number):Team[]{const byZone=(zone:Zone)=>{const ranked=teams.filter(t=>t.zone===zone);return limit?ranked.slice(0,limit):ranked;};if(this.exportZoneScope==='A')return byZone('A');if(this.exportZoneScope==='B')return byZone('B');if(this.exportZoneScope==='top5-each')return [...byZone('A'),...byZone('B')];return teams.slice(0,limit||teams.length);}
  get standingsForExport():Team[]{const ranked=this.rankTeams(this.teams);return this.exportZoneScope==='A'||this.exportZoneScope==='B'?this.teamsForScope(ranked):this.teamsForScope(ranked,5);}
  get scorersForExport():TournamentScorer[]{const selected=this.exportZoneScope==='A'||this.exportZoneScope==='B'?this.scorers.filter(s=>s.teamZone===this.exportZoneScope):this.scorers;const sorted=[...selected].sort((a,b)=>b.goals-a.goals||a.playerName.localeCompare(b.playerName,'es')||a.teamName.localeCompare(b.teamName,'es'));if(this.exportZoneScope==='top5-each')return (['A','B'] as Zone[]).flatMap(zone=>sorted.filter(s=>s.teamZone===zone).slice(0,5));return sorted.slice(0,15);}
  get scorersAvailableForExport():number{return this.exportZoneScope==='A'||this.exportZoneScope==='B'?this.scorers.filter(s=>s.teamZone===this.exportZoneScope).length:this.scorers.length;}
  cleanSheetsForTeam(team:Team):number{const completed=this.matches.filter(m=>m.homeScore!==null&&m.awayScore!==null);return completed.reduce((sum,m)=>sum+((m.home===team.id&&m.awayScore===0)||(m.away===team.id&&m.homeScore===0)?1:0),0);}
  get cleanSheetsForExport():{team:Team;cleanSheets:number}[]{const rows=this.teams.map(team=>({team,cleanSheets:this.cleanSheetsForTeam(team)})).sort((a,b)=>b.cleanSheets-a.cleanSheets||b.team.played-a.team.played||a.team.name.localeCompare(b.team.name,'es'));if(this.exportZoneScope==='top5-each')return (['A','B'] as Zone[]).flatMap(zone=>rows.filter(r=>r.team.zone===zone).slice(0,5));if(this.exportZoneScope==='A'||this.exportZoneScope==='B')return rows.filter(r=>r.team.zone===this.exportZoneScope).slice(0,5);return rows.slice(0,5);}
  get metricTeamsForExport():Team[]{const ranked=this.exportType==='attack'?[...this.teams].sort((a,b)=>b.gf-a.gf||b.pts-a.pts):this.exportType==='defense'?[...this.teams].sort((a,b)=>a.ga-b.ga||b.pts-a.pts):this.exportType==='wins'?[...this.teams].sort((a,b)=>b.won-a.won||b.pts-a.pts):this.exportType==='points'?[...this.teams].sort((a,b)=>b.pts-a.pts||(b.gf-b.ga)-(a.gf-a.ga)):this.rankTeams(this.teams);return this.teamsForScope(ranked,5);}
  get exportRowCount():number{return this.exportType==='scorers'?this.scorersForExport.length:this.exportType==='clean-sheets'?this.cleanSheetsForExport.length:this.exportType==='standings'?this.standingsForExport.length:this.metricTeamsForExport.length;}
  openStandingsExport():void{this.exportType='standings';this.openExportModal();}
  openScorersExport():void{this.exportType='scorers';this.openExportModal();}
  private openExportModal():void{this.openModal('export-standings');setTimeout(()=>void this.refreshExportPreview(),80);}
  changeExportZoneScope(scope:'A'|'B'|'both'|'top5-each'):void{this.exportZoneScope=scope;void this.refreshExportPreview();}
  changeExportType(type:'standings'|'scorers'|'clean-sheets'|'stats'|'attack'|'defense'|'wins'|'points'):void{this.exportType=type;void this.refreshExportPreview();}
  chooseExportSponsor(slot:ExportSponsorSlot,sponsorId:string):void{slot.sponsorId=sponsorId;slot.dataUrl='';slot.fileName='';slot.imageUrl=this.sponsors.find(s=>s.id===sponsorId)?.logo||'';void this.refreshExportPreview();}
  loadExportSponsorFile(slot:ExportSponsorSlot,event:Event):void{const input=event.target as HTMLInputElement;const file=input.files?.[0];if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)){this.notify('El sponsor debe ser PNG, JPG o WebP.');input.value='';return;}if(file.size>8*1024*1024){this.notify('El archivo del sponsor no puede superar 8 MB.');input.value='';return;}const reader=new FileReader();reader.onload=()=>{slot.sponsorId='';slot.dataUrl=String(reader.result||'');slot.imageUrl='';slot.fileName=file.name;void this.refreshExportPreview();};reader.readAsDataURL(file);}
  clearExportSponsor(slot:ExportSponsorSlot):void{slot.sponsorId='';slot.dataUrl='';slot.imageUrl='';slot.fileName='';void this.refreshExportPreview();}
  private async refreshExportPreview():Promise<void>{if(this.activeModal!=='export-standings')return;const renderId=++this.exportRenderId;try{const data=await this.createExportPng();if(renderId===this.exportRenderId)this.exportPreview=data;}catch{if(renderId===this.exportRenderId)this.exportPreview='';}}
  async downloadExportPng():Promise<void>{this.exportBusy=true;try{const png=await this.createExportPng();this.exportPreview=png;const scope=this.exportZoneScope.toLowerCase();const suffix=this.exportType==='standings'?`${scope}-tabla`:this.exportType==='scorers'?`${scope}-goleadores`:this.exportType==='clean-sheets'?`${scope}-vallas-invictas`:`${scope}-${this.exportType}`;const link=document.createElement('a');link.href=png;link.download=`copa-max-${this.activeYear}-${suffix}.png`;link.click();this.notify('Imagen PNG descargada.');}catch{this.notify('No se pudo generar la imagen. Revisá las fotos de los escudos e intentá de nuevo.');}finally{this.exportBusy=false;}}
  private async createExportPng():Promise<string>{if(this.exportType==='scorers')return this.createScorersPng();if(this.exportType!=='standings')return this.createMetricPng();return this.createStandingsPng();}
  private async createStandingsPng():Promise<string>{
    const width=1080,height=1350,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('No se pudo crear el canvas.');
    const teams=this.standingsForExport;const images=await Promise.all([...teams.map(t=>this.loadCanvasImage(t.logo)),...this.exportSponsorSlots.map(s=>this.loadCanvasImage(s.dataUrl||s.imageUrl))]);const teamImages=images.slice(0,teams.length);const sponsorImages=images.slice(teams.length);
    this.drawStandingsGraphic(ctx,width,height,teams,teamImages,sponsorImages);return canvas.toDataURL('image/png');
  }
  private async createScorersPng():Promise<string>{
    const width=1080,rowY=302,rowEnd=1045,rowH=(rowEnd-rowY)/Math.max(10,this.scorersForExport.length),bottomY=1110,height=1350,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('No se pudo crear el canvas.');
    const scorers=this.scorersForExport;const images=await Promise.all([...scorers.map(s=>this.loadCanvasImage(s.teamLogo)),...this.exportSponsorSlots.map(s=>this.loadCanvasImage(s.dataUrl||s.imageUrl))]);const scorerImages=images.slice(0,scorers.length),sponsorImages=images.slice(scorers.length);
    this.drawScorersGraphic(ctx,width,height,bottomY,rowH,scorers,scorerImages,sponsorImages);return canvas.toDataURL('image/png');
  }
  private async createMetricPng():Promise<string>{
    const width=1080,height=1350,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('No se pudo crear el canvas.');
    const teams=this.exportType==='clean-sheets'?this.cleanSheetsForExport.map(row=>row.team):this.metricTeamsForExport;const images=await Promise.all([...teams.map(t=>this.loadCanvasImage(t.logo)),...this.exportSponsorSlots.map(s=>this.loadCanvasImage(s.dataUrl||s.imageUrl))]);this.drawMetricGraphic(ctx,width,height,teams,images.slice(0,teams.length),images.slice(teams.length));return canvas.toDataURL('image/png');
  }
  private drawMetricGraphic(ctx:CanvasRenderingContext2D,w:number,h:number,teams:Team[],teamImages:(HTMLImageElement|null)[],sponsorImages:(HTMLImageElement|null)[]):void{
    ctx.fillStyle='#02070c';ctx.fillRect(0,0,w,h);const glow=ctx.createRadialGradient(w*.5,h*.38,60,w*.5,h*.38,830);glow.addColorStop(0,'#099af4');glow.addColorStop(.54,'#006ad2');glow.addColorStop(1,'#02070c');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    ctx.save();ctx.filter='blur(18px)';ctx.fillStyle='#f8fbffbb';ctx.beginPath();ctx.ellipse(540,690,230,900,0,0,Math.PI*2);ctx.fill();ctx.restore();
    const drawContain=(img:HTMLImageElement|null,x:number,y:number,bw:number,bh:number,pad=12)=>{if(!img)return;ctx.fillStyle='#f8f8f6';ctx.fillRect(x,y,bw,bh);const scale=Math.min((bw-pad*2)/img.naturalWidth,(bh-pad*2)/img.naturalHeight);const iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;ctx.drawImage(img,x+(bw-iw)/2,y+(bh-ih)/2,iw,ih);};
    drawContain(sponsorImages[0],16,9,354,197,8);drawContain(sponsorImages[1],728,9,308,186,8);
    const isClean=this.exportType==='clean-sheets';const title=this.exportType==='stats'?'ESTADÍSTICAS':this.exportType==='attack'?'MEJOR ATAQUE':this.exportType==='defense'?'VALLA MENOS VENCIDA':this.exportType==='wins'?'MÁS VICTORIAS':this.exportType==='points'?'MÁS PUNTOS':'VALLAS INVICTAS';const metricLabels=isClean?['ARCO EN CERO','PJ']:this.exportType==='stats'?['PJ','PG','PE','PP','GF','GC','DG','PTS']:this.exportType==='attack'?['GF','PJ','PTS']:this.exportType==='defense'?['GC','PJ','PTS']:this.exportType==='wins'?['PG','PJ','PTS']:['PTS','DG','GF'];ctx.textAlign='center';ctx.fillStyle='#ffd21a';ctx.font='900 38px Impact, "Arial Narrow", sans-serif';ctx.fillText('COPA MAX',540,39);ctx.fillStyle='#fff';ctx.font=`950 ${isClean?74:78}px Impact, "Arial Narrow", sans-serif`;ctx.fillText(title,540,160,600);
    const x=100,tableW=880,headY=218,headH=62,rowY=302,rowEnd=1045,rowH=(rowEnd-rowY)/Math.max(10,teams.length),posW=58,zoneW=68,teamW=230,metricCount=metricLabels.length,metricW=(tableW-posW-zoneW-teamW)/metricCount;
    const labels=['POS','ZONA','EQUIPO',...metricLabels];ctx.fillStyle='#ffcf16';ctx.fillRect(x,headY,tableW,headH);ctx.fillStyle='#153bd6';ctx.font=`800 ${metricCount>3?15:20}px "Arial Narrow", Arial, sans-serif`;ctx.textAlign='center';let cursor=x;const centers:number[]=[x+posW/2];cursor+=posW;centers.push(cursor+zoneW/2);cursor+=zoneW;centers.push(cursor+teamW/2);cursor+=teamW;for(let i=0;i<metricCount;i++){centers.push(cursor+metricW/2);cursor+=metricW;}labels.forEach((label,i)=>ctx.fillText(label,centers[i],headY+40));
    teams.forEach((team,index)=>{const y=rowY+index*rowH;ctx.fillStyle=index%2?'#1b34b7':'#123ffa';ctx.fillRect(x+posW,y,tableW-posW,rowH+.5);ctx.fillStyle='#fff';ctx.fillRect(x,y,posW,rowH+.5);ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle='#1d1d1d';ctx.font=`700 ${Math.min(22,rowH*.35)}px Arial, sans-serif`;ctx.fillText(String(index+1),x+posW/2,y+rowH/2);
      const teamColX=x+posW+zoneW,logo=teamImages[index],logoSize=Math.min(42,rowH*.7),logoX=teamColX+8;if(logo){const scale=Math.min(logoSize/logo.naturalWidth,logoSize/logo.naturalHeight),iw=logo.naturalWidth*scale,ih=logo.naturalHeight*scale;ctx.drawImage(logo,logoX+(logoSize-iw)/2,y+(rowH-ih)/2,iw,ih);}const teamName=team.name.toLocaleUpperCase('es'),nameX=teamColX+58,nameMax=teamW-68;ctx.textAlign='center';ctx.fillStyle='#fff';ctx.font=`800 ${Math.min(18,rowH*.27)}px Arial, sans-serif`;ctx.fillText(team.zone,centers[1],y+rowH/2);ctx.textAlign='left';ctx.font=`600 ${this.canvasFontSizeToFit(ctx,teamName,600,'"Arial Narrow", Arial, sans-serif',nameMax,Math.min(isClean?23:19,rowH*.3),12)}px "Arial Narrow", Arial, sans-serif`;ctx.fillText(teamName,nameX,y+rowH/2);
      const values=isClean?[this.cleanSheetsForTeam(team),team.played]:this.exportType==='stats'?[team.played,team.won,team.drawn,team.lost,team.gf,team.ga,team.gf-team.ga,team.pts]:this.exportType==='attack'?[team.gf,team.played,team.pts]:this.exportType==='defense'?[team.ga,team.played,team.pts]:this.exportType==='wins'?[team.won,team.played,team.pts]:[team.pts,team.gf-team.ga,team.gf];values.forEach((value,i)=>{ctx.textAlign='center';ctx.fillStyle=i===0||i===values.length-1?'#ffcf16':'#fff';ctx.font=`700 ${Math.min(isClean?24:18,rowH*.31)}px "Arial Narrow", Arial, sans-serif`;ctx.fillText(String(value),centers[i+3],y+rowH/2);});ctx.textBaseline='alphabetic';
    });
    drawContain(sponsorImages[2],24,1110,230,235,7);drawContain(sponsorImages[3],482,1106,166,239,7);drawContain(sponsorImages[4],800,1124,240,208,7);
  }
  private loadCanvasImage(source:string):Promise<HTMLImageElement|null>{if(!source)return Promise.resolve(null);return new Promise(resolve=>{const img=new Image();img.crossOrigin='anonymous';img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src=source;});}
  private canvasFontSizeToFit(ctx:CanvasRenderingContext2D,text:string,weight:number,family:string,maxWidth:number,preferred:number,minimum=12):number{for(let size=preferred;size>minimum;size--){ctx.font=`${weight} ${size}px ${family}`;if(ctx.measureText(text).width<=maxWidth)return size;}return minimum;}
  private drawStandingsGraphic(ctx:CanvasRenderingContext2D,w:number,h:number,teams:Team[],teamImages:(HTMLImageElement|null)[],sponsorImages:(HTMLImageElement|null)[]):void{
    ctx.fillStyle='#02070c';ctx.fillRect(0,0,w,h);const glow=ctx.createRadialGradient(w*.5,h*.42,60,w*.5,h*.42,830);glow.addColorStop(0,'#099af4');glow.addColorStop(.54,'#006ad2');glow.addColorStop(1,'#02070c');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    ctx.save();ctx.filter='blur(18px)';ctx.fillStyle='#f8fbffbb';ctx.beginPath();ctx.ellipse(540,710,230,920,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff';ctx.font='950 300px Impact, sans-serif';ctx.textAlign='center';ctx.fillText('COPA',530,970);ctx.restore();
    const shard=(pts:number[][],color:string)=>{ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);pts.slice(1).forEach(p=>ctx.lineTo(p[0],p[1]));ctx.closePath();ctx.fillStyle=color;ctx.fill();};
    shard([[0,55],[96,0],[35,104]],'#173eff');shard([[0,295],[85,250],[25,327]],'#143cff');shard([[0,430],[62,397],[0,477]],'#fff');shard([[0,642],[70,608],[0,681]],'#173eff');shard([[0,780],[50,750],[0,831]],'#fff');shard([[0,1008],[91,962],[0,1061]],'#143cff');shard([[1080,42],[1000,0],[1047,103]],'#fff');shard([[1080,370],[1022,351],[1080,421]],'#173eff');shard([[1080,642],[1008,611],[1080,692]],'#143cff');shard([[1080,1002],[1000,972],[1080,1081]],'#fff');shard([[1080,1155],[1008,1127],[1080,1223]],'#173eff');
    const drawContain=(img:HTMLImageElement|null,x:number,y:number,bw:number,bh:number,pad=12)=>{if(!img)return;ctx.fillStyle='#f8f8f6';ctx.fillRect(x,y,bw,bh);const scale=Math.min((bw-pad*2)/img.naturalWidth,(bh-pad*2)/img.naturalHeight);const iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;ctx.drawImage(img,x+(bw-iw)/2,y+(bh-ih)/2,iw,ih);};
    drawContain(sponsorImages[0],16,9,354,197,8);drawContain(sponsorImages[1],728,9,308,186,8);
    ctx.textAlign='center';ctx.fillStyle='#ffd21a';ctx.font='900 38px Impact, "Arial Narrow", sans-serif';ctx.fillText('COPA MAX',540,39);
    ctx.fillStyle='#fff';ctx.font=`950 ${this.exportZoneScope==='A'||this.exportZoneScope==='B'?126:92}px Impact, "Arial Narrow", sans-serif`;ctx.fillText(this.exportScopeLabel,540,174,800);
    const x=156,tableW=782,headY=218,headH=62,rowY=302,rowEnd=1095,posW=79,teamW=254,statW=(tableW-posW-teamW)/6,rowH=teams.length?Math.min(88,(rowEnd-rowY)/teams.length):78;
    ctx.fillStyle='#ffcf16';ctx.fillRect(x,headY,tableW,headH);ctx.fillStyle='#153bd6';ctx.font='800 23px "Arial Narrow", Arial, sans-serif';ctx.textAlign='center';const labels=['POS','EQUIPO','PJ','GF','G','E','P','PTS'];const centers=[x+posW/2,x+posW+teamW/2,...Array.from({length:6},(_,i)=>x+posW+teamW+statW*(i+.5))];labels.forEach((label,i)=>ctx.fillText(label,centers[i],headY+40));
    teams.forEach((team,index)=>{const y=rowY+index*rowH;ctx.fillStyle=index%2?'#1b34b7':'#123ffa';ctx.fillRect(x+posW,y,tableW-posW,rowH+.5);ctx.fillStyle='#fff';ctx.fillRect(x,y,posW,rowH+.5);ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle='#1d1d1d';ctx.font=`700 ${Math.min(25,rowH*.34)}px Arial, sans-serif`;ctx.fillText(String(index+1),x+posW/2,y+rowH/2);
      const teamCellX=x+posW,logoSlot=54,logoSize=Math.min(50,rowH*.72),logoX=teamCellX+teamW-logoSlot-12,nameX=teamCellX+30,nameMaxWidth=Math.max(30,logoX-12-nameX);ctx.textAlign='left';ctx.fillStyle='#fff';const teamLabel=team.name.toLocaleUpperCase('es');ctx.font=`500 ${this.canvasFontSizeToFit(ctx,teamLabel,500,'"Arial Narrow", Arial, sans-serif',nameMaxWidth,Math.min(26,rowH*.34),12)}px "Arial Narrow", Arial, sans-serif`;ctx.fillText(teamLabel,nameX,y+rowH/2);const logo=teamImages[index];if(logo){const scale=Math.min(logoSize/logo.naturalWidth,logoSize/logo.naturalHeight);const iw=logo.naturalWidth*scale,ih=logo.naturalHeight*scale;ctx.drawImage(logo,logoX+(logoSlot-iw)/2,y+(rowH-ih)/2,iw,ih);}
      const values=[team.played,team.gf,team.won,team.drawn,team.lost,team.pts];values.forEach((value,i)=>{ctx.textAlign='center';ctx.fillStyle=i===5?'#ffcf16':'#fff';ctx.font=`500 ${Math.min(25,rowH*.34)}px "Arial Narrow", Arial, sans-serif`;ctx.fillText(String(value),x+posW+teamW+statW*(i+.5),y+rowH/2);});ctx.textBaseline='alphabetic';
    });
    drawContain(sponsorImages[2],24,1110,230,235,7);drawContain(sponsorImages[3],482,1106,166,239,7);drawContain(sponsorImages[4],800,1124,240,208,7);
  }
  private drawScorersGraphic(ctx:CanvasRenderingContext2D,w:number,h:number,bottomY:number,rowH:number,scorers:TournamentScorer[],teamImages:(HTMLImageElement|null)[],sponsorImages:(HTMLImageElement|null)[]):void{
    ctx.fillStyle='#02070c';ctx.fillRect(0,0,w,h);const glow=ctx.createRadialGradient(w*.5,h*.34,60,w*.5,h*.34,Math.max(830,h*.62));glow.addColorStop(0,'#099af4');glow.addColorStop(.54,'#006ad2');glow.addColorStop(1,'#02070c');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    ctx.save();ctx.filter='blur(18px)';ctx.fillStyle='#f8fbff9c';ctx.beginPath();ctx.ellipse(540,h*.5,230,h*.47,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff';ctx.font='950 300px Impact, sans-serif';ctx.textAlign='center';ctx.fillText('COPA MAX',530,h*.69);ctx.restore();
    const shard=(pts:number[][],color:string)=>{ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);pts.slice(1).forEach(p=>ctx.lineTo(p[0],p[1]));ctx.closePath();ctx.fillStyle=color;ctx.fill();};
    shard([[0,55],[96,0],[35,104]],'#173eff');shard([[0,295],[85,250],[25,327]],'#143cff');shard([[0,430],[62,397],[0,477]],'#fff');shard([[0,642],[70,608],[0,681]],'#173eff');shard([[0,780],[50,750],[0,831]],'#fff');shard([[0,1008],[91,962],[0,1061]],'#143cff');shard([[1080,42],[1000,0],[1047,103]],'#fff');shard([[1080,370],[1022,351],[1080,421]],'#173eff');shard([[1080,642],[1008,611],[1080,692]],'#143cff');shard([[1080,1002],[1000,972],[1080,1081]],'#fff');shard([[1080,1155],[1008,1127],[1080,1223]],'#173eff');
    const drawContain=(img:HTMLImageElement|null,x:number,y:number,bw:number,bh:number,pad=12)=>{if(!img)return;ctx.fillStyle='#f8f8f6';ctx.fillRect(x,y,bw,bh);const scale=Math.min((bw-pad*2)/img.naturalWidth,(bh-pad*2)/img.naturalHeight);const iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;ctx.drawImage(img,x+(bw-iw)/2,y+(bh-ih)/2,iw,ih);};
    drawContain(sponsorImages[0],16,9,354,197,8);drawContain(sponsorImages[1],728,9,308,186,8);
    ctx.textAlign='center';ctx.fillStyle='#ffd21a';ctx.font='900 38px Impact, "Arial Narrow", sans-serif';ctx.fillText('COPA MAX',540,39);ctx.fillStyle='#fff';ctx.font='950 78px Impact, "Arial Narrow", sans-serif';ctx.fillText('GOLEADORES',540,160,330);
    const x=156,tableW=782,headY=218,headH=62,posW=76,playerW=330,teamW=248,goalsW=tableW-posW-playerW-teamW;
    ctx.fillStyle='#ffcf16';ctx.fillRect(x,headY,tableW,headH);ctx.fillStyle='#153bd6';ctx.font='800 22px "Arial Narrow", Arial, sans-serif';ctx.textAlign='center';const labels=['POS','JUGADOR','EQUIPO','GOLES'];const centers=[x+posW/2,x+posW+playerW/2,x+posW+playerW+teamW/2,x+posW+playerW+teamW+goalsW/2];labels.forEach((label,i)=>ctx.fillText(label,centers[i],headY+40));
    scorers.forEach((scorer,index)=>{const y=302+index*rowH,teamCellX=x+posW+playerW;ctx.fillStyle=index%2?'#1b34b7':'#123ffa';ctx.fillRect(x+posW,y,tableW-posW,rowH+.5);ctx.fillStyle='#fff';ctx.fillRect(x,y,posW,rowH+.5);ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle='#1d1d1d';ctx.font='700 22px Arial, sans-serif';ctx.fillText(String(index+1),x+posW/2,y+rowH/2);
      ctx.textAlign='left';ctx.fillStyle='#fff';const playerName=scorer.playerName.toLocaleUpperCase('es'),nameMaxWidth=playerW-43;ctx.font=`500 ${this.canvasFontSizeToFit(ctx,playerName,500,'"Arial Narrow", Arial, sans-serif',nameMaxWidth,Math.min(22,rowH*.4),12)}px "Arial Narrow", Arial, sans-serif`;ctx.fillText(playerName,x+posW+23,y+rowH/2);
      const logoSlot=48,logoSize=Math.min(42,rowH*.76),logoX=teamCellX+teamW-logoSlot-12,nameX=teamCellX+19,nameMax=logoX-10-nameX,teamName=scorer.teamName.toLocaleUpperCase('es');ctx.font=`500 ${this.canvasFontSizeToFit(ctx,teamName,500,'"Arial Narrow", Arial, sans-serif',nameMax,Math.min(20,rowH*.37),12)}px "Arial Narrow", Arial, sans-serif`;ctx.fillText(teamName,nameX,y+rowH/2);const logo=teamImages[index];if(logo){const scale=Math.min(logoSize/logo.naturalWidth,logoSize/logo.naturalHeight);const iw=logo.naturalWidth*scale,ih=logo.naturalHeight*scale;ctx.drawImage(logo,logoX+(logoSlot-iw)/2,y+(rowH-ih)/2,iw,ih);}
      ctx.textAlign='center';ctx.fillStyle='#ffcf16';ctx.font=`700 ${Math.min(24,rowH*.42)}px "Arial Narrow", Arial, sans-serif`;ctx.fillText(String(scorer.goals),x+posW+playerW+teamW+goalsW/2,y+rowH/2);ctx.textBaseline='alphabetic';
    });
    shard([[0,bottomY+15],[16,bottomY+9],[0,bottomY+42]],'#173eff');shard([[1080,bottomY+34],[1064,bottomY+27],[1080,bottomY+62]],'#fff');
    drawContain(sponsorImages[2],24,bottomY,230,235,7);drawContain(sponsorImages[3],482,bottomY-4,166,239,7);drawContain(sponsorImages[4],800,bottomY+14,240,208,7);
  }
  tournamentsForYear(year:number):TournamentSummary[]{return this.availableTournaments.filter(t=>t.year===Number(year)).sort((a,b)=>a.edition-b.edition);}
  get filteredMatches():Match[]{return this.matchFilterRound==='all'?this.matches:this.matches.filter(m=>m.round===Number(this.matchFilterRound));}
  async selectYear(year:number):Promise<void>{
    this.activeYear=Number(year);const first=this.tournamentsForYear(this.activeYear)[0];
    if(first){this.activeTournamentId=first.id;await this.loadTournament(first.id);}else{this.activeTournamentId='';this.teams=[];this.players=[];this.matches=[];this.sponsors=[];this.postseasonCups=[];this.scorers=[];this.refreshRounds();}
  }
  async loadTournament(tournamentId:string):Promise<void>{
    const selected=this.availableTournaments.find(t=>t.id===tournamentId);if(!selected)return;
    this.activeTournamentId=selected.id;this.activeYear=selected.year;this.loadingData=true;this.dashboardError='';
    try{const season=await this.data.loadTournament(tournamentId);const summary=this.availableTournaments.find(t=>t.id===tournamentId);this.activeRoundCount=summary?.roundCount||18;this.activeRound=Math.min(this.activeRoundCount,summary?.activeRound||1);this.matchFilterRound='all';this.teams=season.teams;this.players=season.players;this.matches=season.matches;this.sponsors=season.sponsors;this.refreshRounds();this.scorerError='';try{this.postseasonCups=await this.data.loadPostseasonCups(tournamentId);this.cupTypes=Array.from(new Set(['ORO','PLATA',...this.postseasonCups.map(c=>c.type)]));this.ensureCupMatchForms();}catch(error){this.postseasonCups=[];this.dashboardError=this.errorText(error);}try{this.scorers=await this.data.loadTournamentScorers(tournamentId);this.scorerGoalEdits=Object.fromEntries(this.scorers.map(s=>[s.id,s.goals]));}catch(error){this.scorers=[];this.scorerError=this.scorerErrorText(error);}}
    catch(error){this.dashboardError=this.errorText(error);this.teams=[];this.players=[];this.matches=[];this.sponsors=[];this.scorers=[];this.scorerForm={teamId:'',playerId:'',playerName:'',goals:0};this.refreshRounds();}
    finally{this.loadingData=false;this.cdr.markForCheck();}
  }
  async createTournament():Promise<void>{
    const year=Number(this.newSeasonYear);if(!Number.isInteger(year)||year<2000||year>2100){this.notify('Ingresá un año válido');return;}const roundCount=Number(this.newTournamentRoundCount);if(!Number.isInteger(roundCount)||roundCount<1||roundCount>60){this.notify('La cantidad de fechas debe ser entre 1 y 60.');return;}
    try{const tournament=await this.data.createTournament(year,this.newTournamentName,roundCount);this.availableYears=await this.data.getYears();this.availableTournaments=await this.data.getTournaments();this.activeYear=year;this.newTournamentName=`Torneo ${tournament.edition+1}`;await this.loadTournament(tournament.id);this.closeModal();this.notify(`${tournament.name} creado`);}
    catch(error){this.dashboardError=this.errorText(error);}
  }
  deleteTournament():void{this.askDelete({kind:'season',id:this.activeTournamentId});}
  private async performDeleteTournament():Promise<void>{
    const tournament=this.availableTournaments.find(t=>t.id===this.activeTournamentId);if(!tournament)return;
    this.loadingData=true;this.dashboardError='';
    try{
      await this.data.deleteTournament(tournament.id);
      this.availableTournaments=this.availableTournaments.filter(t=>t.id!==tournament.id);
      this.availableYears=await this.data.getYears();
      const next=this.tournamentsForYear(this.activeYear)[0]||this.availableTournaments[0];
      if(next)await this.loadTournament(next.id);
      else{this.activeTournamentId='';this.clearTournamentData();this.newTournamentName='Torneo 1';this.dashboardError=`“${tournament.name}” fue eliminado. Creá otro torneo cuando quieras.`;}
      this.closeModal();this.notify(`Torneo ${tournament.name} eliminado`);
    }catch(error){this.dashboardError=this.errorText(error);}
    finally{this.loadingData=false;this.cdr.markForCheck();}
  }
  async login():Promise<void>{
    this.loginError='';this.loginBusy=true;
    try{await this.auth.signInAsAdmin(this.email.trim(),this.password);this.authenticated=true;this.password='';await this.initializeDashboard();}
    catch(error){this.loginError=this.errorText(error);}
    finally{this.loginBusy=false;this.cdr.markForCheck();}
  }
  async logout():Promise<void>{await this.auth.signOut();this.authenticated=false;this.email='';this.password='';}
  jumpToSection(event:Event,id:string):void{
    event.preventDefault();
    const section=document.getElementById(id);
    if(!section)return;
    history.replaceState(null,'',`#${id}`);
    section.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  }
  team(id:string):Team|undefined{return this.teams.find(t=>t.id===id);}
  teamsForZone(zone:Zone):Team[]{return this.teams.filter(t=>t.zone===zone);}
  teamsForMatchZone(zone:TournamentMatchZone):Team[]{return zone==='INTERZONAL'?this.teams:this.teamsForZone(zone);}
  clearMatchTeams():void{this.matchForm.home='';this.matchForm.away='';}
  onLogoSelected(event:Event):void{
    const input=event.target as HTMLInputElement;const file=input.files?.[0]||null;
    if(!file){this.teamLogoFile=null;this.teamLogoPreview='';return;}
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)){this.clearLogoPreview();this.dashboardError='El escudo debe ser PNG, JPG o WebP.';input.value='';return;}
    if(file.size>5*1024*1024){this.clearLogoPreview();this.dashboardError='El escudo no puede superar 5 MB.';input.value='';return;}
    this.dashboardError='';this.teamForm.logo='';this.clearLogoPreview();this.teamLogoFile=file;this.teamLogoPreview=URL.createObjectURL(file);
  }
  onSponsorLogoSelected(event:Event):void{
    const input=event.target as HTMLInputElement;const file=input.files?.[0]||null;
    if(!file){this.sponsorLogoFile=null;this.sponsorLogoPreview='';return;}
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)){this.clearSponsorLogoPreview();this.dashboardError='El logo del sponsor debe ser PNG, JPG o WebP.';input.value='';return;}
    if(file.size>5*1024*1024){this.clearSponsorLogoPreview();this.dashboardError='El logo del sponsor no puede superar 5 MB.';input.value='';return;}
    this.dashboardError='';this.sponsorForm.logo='';this.clearSponsorLogoPreview();this.sponsorLogoFile=file;this.sponsorLogoPreview=URL.createObjectURL(file);
  }
  roundLabel(round:number):string{return `Fecha ${String(round).padStart(2,'0')}`;}
  get tournamentRounds():number[]{return Array.from({length:this.activeRoundCount||18},(_,i)=>i+1);}
  async setActiveRound(round:number):Promise<void>{const value=Math.max(1,Math.min(this.activeRoundCount,Number(round)));this.activeRound=value;try{await this.data.setTournamentActiveRound(this.activeTournamentId,value);this.availableTournaments=this.availableTournaments.map(t=>t.id===this.activeTournamentId?{...t,activeRound:value}:t);this.notify(`${this.roundLabel(value)} marcada como próxima.`);}catch(error){this.dashboardError=this.errorText(error);}}
  formatDate(date:string|null):string{if(!date)return 'Día a confirmar';const day=date.split('T')[0];return new Intl.DateTimeFormat('es-AR',{day:'2-digit',month:'short'}).format(new Date(`${day}T12:00:00`));}
  formatTime(time:string|null):string{return time?time.slice(0,5):'Hora a confirmar';}
  private refreshRounds():void{this.rounds=this.tournamentRounds;if(!this.rounds.includes(this.matchForm.round))this.matchForm.round=this.rounds[0]||1;}
  private clearTournamentData():void{this.teams=[];this.players=[];this.matches=[];this.sponsors=[];this.postseasonCups=[];this.scorers=[];this.scorerGoalEdits={};this.scorerError='';this.scorerForm={teamId:'',playerId:'',playerName:'',goals:0};this.refreshRounds();}
  scorerPlayers():Player[]{return this.scorerForm.teamId?this.players.filter(p=>p.teamId===this.scorerForm.teamId):this.players;}
  filteredScorers():TournamentScorer[]{const query=this.scorerListSearch.trim().toLocaleLowerCase('es-AR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');return this.scorers.filter(s=>!query||`${s.playerName} ${s.teamName}`.toLocaleLowerCase('es-AR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(query));}
  selectScorerPlayer(playerId:string):void{this.scorerForm.playerId=playerId;const player=this.players.find(p=>p.id===playerId);if(player){this.scorerForm.teamId=player.teamId;this.scorerForm.playerName=player.name;}}
  async addScorer():Promise<void>{const f=this.scorerForm;this.scorerError='';if(!this.canEditTournament||!f.teamId||f.playerName.trim().length<2||!Number.isInteger(Number(f.goals))||Number(f.goals)<0){this.notify('Elegí el equipo, el nombre del goleador y una cantidad válida de goles.');return;}try{await this.data.addTournamentScorer(this.activeTournamentId,{teamId:f.teamId,playerId:f.playerId||null,playerName:f.playerName.trim(),goals:Number(f.goals)});this.scorers=await this.data.loadTournamentScorers(this.activeTournamentId);this.scorerGoalEdits=Object.fromEntries(this.scorers.map(s=>[s.id,s.goals]));this.scorerForm={teamId:f.teamId,playerId:'',playerName:'',goals:0};this.closeModal();this.notify('Goles cargados correctamente.');}catch(error){this.scorerError=this.scorerErrorText(error);}}
  async saveScorerGoals(scorer:TournamentScorer):Promise<void>{const goals=Number(this.scorerEditForm.goals);if(!Number.isInteger(goals)||goals<0){this.notify('Los goles tienen que ser un número igual o mayor a cero.');return;}try{await this.data.updateTournamentScorerGoals(scorer.id,goals);this.scorers=await this.data.loadTournamentScorers(this.activeTournamentId);this.scorerGoalEdits=Object.fromEntries(this.scorers.map(s=>[s.id,s.goals]));this.closeModal();this.notify('Goles actualizados.');}catch(error){this.dashboardError=this.errorText(error);}}
  async addOneScorerGoal(scorer:TournamentScorer):Promise<void>{this.scorerGoalEdits[scorer.id]=scorer.goals+1;await this.saveScorerGoals(scorer);}
  async deleteScorer(id:string):Promise<void>{try{await this.data.deleteTournamentScorer(id);this.scorers=this.scorers.filter(s=>s.id!==id);delete this.scorerGoalEdits[id];this.notify('Goleador quitado del torneo.');}catch(error){this.dashboardError=this.errorText(error);}}
  async addTeam():Promise<void>{
    if(!this.canEditTournament){this.dashboardError='Elegí o creá un torneo antes de cargar clubes.';return;}
    const name=this.teamForm.name.trim();if(!name){this.notify('Ingresá el nombre del equipo');return;}
    this.savingTeam=true;
    try{const logo=this.teamLogoFile?await this.data.uploadTeamLogo(this.activeYear,this.activeTournamentId,this.teamLogoFile):this.teamForm.logo.trim();const team=await this.data.addTeam(this.activeYear,this.activeTournamentId,{name,zone:this.teamForm.zone,logo});this.teams=[...this.teams,team];this.teamForm={name:'',zone:'A',logo:''};this.clearLogoPreview();this.closeModal();this.notify('Equipo agregado');}
    catch(error){this.dashboardError=this.errorText(error);}
    finally{this.savingTeam=false;}
  }
  async createTeamOwner():Promise<void>{
    if(!this.ownerForm.teamId||!this.ownerForm.email.trim()){this.dashboardError='Seleccioná un equipo e ingresá el email de su responsable.';return;}
    this.ownerBusy=true;this.dashboardError='';this.ownerCredentials=null;
    try{this.ownerCredentials=await this.data.createTeamOwnerAccount(this.ownerForm.teamId,this.ownerForm.email.trim());this.notify('Acceso de club generado.');}
    catch(error){this.dashboardError=this.errorText(error);}
    finally{this.ownerBusy=false;this.cdr.markForCheck();}
  }
  async copyOwnerCredentials():Promise<void>{if(!this.ownerCredentials)return;try{await navigator.clipboard.writeText(`Email: ${this.ownerCredentials.email}\nContraseña temporal: ${this.ownerCredentials.temporaryPassword}`);this.notify('Credenciales copiadas.');}catch{this.notify('No se pudieron copiar; seleccioná los datos.');}}
  clearLogoPreview():void{if(this.teamLogoPreview)URL.revokeObjectURL(this.teamLogoPreview);this.teamLogoFile=null;this.teamLogoPreview='';}
  clearSponsorLogoPreview():void{if(this.sponsorLogoPreview)URL.revokeObjectURL(this.sponsorLogoPreview);this.sponsorLogoFile=null;this.sponsorLogoPreview='';}
  openPlayerAdd():void{this.editingPlayer=null;this.playerForm={teamId:'',name:'',number:''};this.clearPlayerPhotoPreview();this.openModal('player');}
  openPlayerEdit(player:Player):void{this.editingPlayer=player;this.playerForm={teamId:player.teamId,name:player.name,number:player.number??''};this.clearPlayerPhotoPreview();this.playerPhotoPreview=player.photoUrl||'';this.openModal('player');}
  onPlayerPhotoSelected(event:Event):void{const input=event.target as HTMLInputElement;const file=input.files?.[0]||null;if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)){this.notify('La foto debe ser PNG, JPG o WebP.');input.value='';return;}if(file.size>8*1024*1024){this.notify('La foto no puede superar 8 MB.');input.value='';return;}this.clearPlayerPhotoPreview();this.playerPhotoFile=file;this.playerPhotoPreview=URL.createObjectURL(file);}
  clearPlayerPhotoPreview():void{if(this.playerPhotoPreview.startsWith('blob:'))URL.revokeObjectURL(this.playerPhotoPreview);this.playerPhotoFile=null;this.playerPhotoPreview='';}
  async addPlayer():Promise<void>{
    const name=this.playerForm.name.trim();if(!name||!this.playerForm.teamId){this.notify('Elegí un equipo y escribí el nombre');return;}if(this.playerForm.number!==''&&(!Number.isInteger(Number(this.playerForm.number))||Number(this.playerForm.number)<1||Number(this.playerForm.number)>99)){this.notify('El dorsal debe estar entre 1 y 99.');return;}
    this.savingPlayer=true;
    try{let photoUrl=this.editingPlayer?.photoUrl||'';if(this.playerPhotoFile)photoUrl=await this.data.uploadTeamAsset(this.playerForm.teamId,this.playerPhotoFile);const values={teamId:this.playerForm.teamId,name,number:this.playerForm.number===''?null:Number(this.playerForm.number),photoUrl};if(this.editingPlayer){const player=await this.data.updatePlayer(this.editingPlayer.id,values);this.players=this.players.map(p=>p.id===player.id?player:p);}else{const player=await this.data.addPlayer(values);this.players=[...this.players,player];}const wasEditing=!!this.editingPlayer;this.savingPlayer=false;this.closeModal();this.notify(wasEditing?'Jugador actualizado':'Jugador agregado');}
    catch(error){this.dashboardError=this.errorText(error);}
    finally{this.savingPlayer=false;}
  }
  async deletePlayer(id:string):Promise<void>{try{await this.data.deletePlayer(id);this.players=this.players.filter(p=>p.id!==id);}catch(error){this.dashboardError=this.errorText(error);}}
  async addSponsor():Promise<void>{
    if(!this.canEditTournament){this.dashboardError='Elegí o creá un torneo antes de cargar sponsors.';return;}
    const name=this.sponsorForm.name.trim();if(!name){this.notify('Ingresá el nombre del sponsor');return;}
    this.savingSponsor=true;
    try{const logo=this.sponsorLogoFile?await this.data.uploadSponsorLogo(this.activeYear,this.activeTournamentId,this.sponsorLogoFile):this.sponsorForm.logo.trim();const sponsor=await this.data.addSponsor(this.activeYear,this.activeTournamentId,{name,logo,url:this.sponsorForm.url.trim(),category:this.sponsorForm.category.trim()||'SPONSOR OFICIAL'});this.sponsors=[...this.sponsors,sponsor];this.sponsorForm={name:'',logo:'',url:'',category:'SPONSOR OFICIAL'};this.clearSponsorLogoPreview();this.closeModal();this.notify('Sponsor agregado al carrusel');}
    catch(error){this.dashboardError=this.errorText(error);}
    finally{this.savingSponsor=false;}
  }
  async deleteSponsor(id:string):Promise<void>{try{await this.data.deleteSponsor(id);this.sponsors=this.sponsors.filter(s=>s.id!==id);this.notify('Sponsor quitado del carrusel');}catch(error){this.dashboardError=this.errorText(error);}}
  async saveMatch():Promise<void>{
    if(!this.canEditTournament){this.dashboardError='Elegí o creá un torneo antes de cargar partidos.';return;}
    const f=this.matchForm;if(!f.home||!f.away||f.home===f.away){this.notify('Elegí dos equipos distintos');return;}
    const homeZone=this.team(f.home)?.zone,awayZone=this.team(f.away)?.zone;
    if(f.zone==='INTERZONAL'?homeZone===awayZone:homeZone!==f.zone||awayZone!==f.zone){this.notify(f.zone==='INTERZONAL'?'Un partido interzonal debe cruzar equipos de las zonas A y B.':'Los dos equipos deben pertenecer a la zona elegida.');return;}
    const scored=f.homeScore!==''&&f.awayScore!=='';
    const match={date:f.date||null,time:f.time||null,round:Number(f.round),zone:f.zone,home:f.home,away:f.away,homeScore:scored?Number(f.homeScore):null,awayScore:scored?Number(f.awayScore):null,venue:f.venue.trim()};
    try{const saved=await this.data.saveMatch(this.activeYear,this.activeTournamentId,match,this.editingId||undefined);this.matches=this.editingId?this.matches.map(m=>m.id===saved.id?saved:m):[...this.matches,saved];this.refreshRounds();await this.refreshStandings();this.resetMatch();this.closeModal();this.notify('Partido guardado · tabla actualizada');}
    catch(error){this.dashboardError=this.errorText(error);}
  }
  editMatch(m:Match):void{this.editingId=m.id;this.matchForm={date:m.date?.split('T')[0]||'',time:m.time||m.date?.split('T')[1]?.slice(0,5)||'',round:m.round,zone:m.zone,home:m.home,away:m.away,homeScore:m.homeScore??'',awayScore:m.awayScore??'',venue:m.venue};this.openModal('match');}
  async deleteMatch(id:string):Promise<void>{try{await this.data.deleteMatch(id);this.matches=this.matches.filter(m=>m.id!==id);await this.refreshStandings();this.notify('Partido eliminado');}catch(error){this.dashboardError=this.errorText(error);}}
  resetMatch():void{this.editingId='';this.matchForm={date:'',time:'',round:this.rounds[0]||1,zone:'A',home:'',away:'',homeScore:'',awayScore:'',venue:''};}
  private async refreshStandings():Promise<void>{const fresh=await this.data.loadTournament(this.activeTournamentId);this.teams=fresh.teams;this.players=fresh.players;this.matches=fresh.matches;this.sponsors=fresh.sponsors;this.refreshRounds();}
  rankedTeams(zone:Zone):Team[]{return this.teams.filter(t=>t.zone===zone).slice().sort((a,b)=>(b.pts-a.pts)||((b.gf-b.ga)-(a.gf-a.ga))||(b.gf-a.gf)||a.name.localeCompare(b.name,'es'));}
  qualifiers(type:PostseasonCupType):Team[]{
    const first=type==='PLATA'?4:0;
    const zoneA=this.rankedTeams('A').slice(first,first+4);
    const zoneB=this.rankedTeams('B').slice(first,first+4);
    // Cuartos cruzados: 1.º A vs 4.º B, 2.º A vs 3.º B,
    // 3.º A vs 2.º B y 4.º A vs 1.º B. Plata usa los puestos 5.º–8.º.
    return [zoneA[0],zoneB[3],zoneA[1],zoneB[2],zoneA[2],zoneB[1],zoneA[3],zoneB[0]].filter((team):team is Team=>!!team);
  }
  cup(type:PostseasonCupType):PostseasonCup|undefined{return this.postseasonCups.find(c=>c.type===type);}
  allLeagueMatchesComplete():boolean{return this.matches.length>0&&this.matches.every(m=>m.homeScore!==null&&m.awayScore!==null);}
  cupRoundName(round:number):string{return round===1?'CUARTOS DE FINAL':round===2?'SEMIFINAL':'FINAL';}
  cupMatchFormFor(cupId:string){return this.cupMatchForms[cupId]||(this.cupMatchForms[cupId]={roundNumber:1,matchNumber:1,homeTeamId:'',awayTeamId:'',homeScore:'',awayScore:'',winnerTeamId:'',date:'',time:'',venue:''});}
  private ensureCupMatchForms():void{for(const cup of this.postseasonCups)if(!this.cupMatchForms[cup.id])this.cupMatchForms[cup.id]={roundNumber:1,matchNumber:cup.matches.filter(m=>m.roundNumber===1).length+1,homeTeamId:'',awayTeamId:'',homeScore:'',awayScore:'',winnerTeamId:'',date:'',time:'',venue:''};}
  setCupRound(cup:PostseasonCup,round:number):void{const f=this.cupMatchFormFor(cup.id);f.roundNumber=Number(round);f.matchNumber=cup.matches.filter(m=>m.roundNumber===f.roundNumber).length+1;f.homeTeamId='';f.awayTeamId='';f.winnerTeamId='';}
  teamsForCupRound(cup:PostseasonCup,round:number){if(round<=1)return cup.entries;const previous=cup.matches.filter(m=>m.roundNumber===round-1);if(!previous.length)return cup.entries;const ids=previous.map(m=>m.homeScore===null||m.awayScore===null?null:m.homeScore===m.awayScore?m.winnerTeamId:m.homeScore>m.awayScore?m.homeTeamId:m.awayTeamId).filter((id):id is string=>!!id);return cup.entries.filter(e=>ids.includes(e.teamId));}
  cupWinner(match:PostseasonCupMatch):string|null{if(match.homeScore===null||match.awayScore===null)return null;if(match.homeScore===match.awayScore)return match.winnerTeamId;return match.homeScore>match.awayScore?match.homeTeamId:match.awayTeamId;}
  qualifyingRank(type:PostseasonCupType,team:Team):number{return this.rankedTeams(team.zone).findIndex(t=>t.id===team.id)+1;}
  teamsAvailableForCup(cup:PostseasonCup):Team[]{return this.teams.filter(t=>!cup.entries.some(e=>e.teamId===t.id));}
  async prepareCup(type:PostseasonCupType):Promise<void>{
    if(!this.canEditTournament)return;
    if(!this.allLeagueMatchesComplete()){this.notify('Completá todos los resultados del torneo antes de abrir las copas.');return;}
    const selected=this.qualifiers(type);if(!selected.length){this.notify('No hay equipos en las posiciones clasificatorias para esta copa.');return;}
    this.loadingData=true;this.dashboardError='';try{await this.data.createPostseasonCup(this.activeTournamentId,type,selected.map((team,index)=>({teamId:team.id,seed:index+1})));this.postseasonCups=await this.data.loadPostseasonCups(this.activeTournamentId);this.ensureCupMatchForms();this.notify(`Copa ${type} creada con ${selected.length} clasificados.`);}catch(error){this.dashboardError=this.errorText(error);}finally{this.loadingData=false;this.cdr.markForCheck();}
  }
  async addCustomCup():Promise<void>{const name=this.customCupName.trim().toUpperCase();if(name.length<2){this.notify('Escribí un nombre para la copa.');return;}if(this.cupTypes.includes(name)){this.notify('Ya existe una copa con ese nombre.');return;}if(!this.allLeagueMatchesComplete()){this.notify('Completá todos los resultados del torneo antes de abrir las copas.');return;}const selected=this.qualifiers('ORO');this.loadingData=true;try{await this.data.createPostseasonCup(this.activeTournamentId,name,selected.map((team,index)=>({teamId:team.id,seed:index+1})));this.postseasonCups=await this.data.loadPostseasonCups(this.activeTournamentId);this.cupTypes=Array.from(new Set(['ORO','PLATA',...this.postseasonCups.map(c=>c.type)]));this.ensureCupMatchForms();this.customCupName='';this.notify(`Copa ${name} creada.`);}catch(error){this.dashboardError=this.errorText(error);}finally{this.loadingData=false;}}
  async addCupTeam(cup:PostseasonCup):Promise<void>{const teamId=this.cupTeamToAdd[cup.id];if(!teamId)return;const team=this.team(teamId);if(!team)return;try{await this.data.addPostseasonCupTeam(cup.id,teamId,cup.entries.length+1);this.postseasonCups=await this.data.loadPostseasonCups(this.activeTournamentId);this.ensureCupMatchForms();this.cupTeamToAdd[cup.id]='';this.notify(`${team.name} agregado a Copa ${cup.type}.`);}catch(error){this.dashboardError=this.errorText(error);}}
  async removeCupTeam(entryId:string):Promise<void>{try{await this.data.removePostseasonCupTeam(entryId);this.postseasonCups=await this.data.loadPostseasonCups(this.activeTournamentId);this.ensureCupMatchForms();this.notify('Clasificado quitado de la copa.');}catch(error){this.dashboardError=this.errorText(error);}}
  editCupMatch(cup:PostseasonCup,match:PostseasonCupMatch):void{this.cupMatchEdit[cup.id]=match.id;this.cupMatchForms[cup.id]={roundNumber:match.roundNumber,matchNumber:match.matchNumber,homeTeamId:match.homeTeamId,awayTeamId:match.awayTeamId,homeScore:match.homeScore??'',awayScore:match.awayScore??'',winnerTeamId:match.winnerTeamId||'',date:match.date||'',time:match.time||'',venue:match.venue||''};}
  async saveCupMatch(cup:PostseasonCup):Promise<void>{const f=this.cupMatchFormFor(cup.id);if(!f.homeTeamId||!f.awayTeamId||f.homeTeamId===f.awayTeamId){this.notify('Elegí dos equipos distintos para el cruce.');return;}if((f.homeScore==='')!==(f.awayScore==='')){this.notify('Completá los dos goles o dejá ambos vacíos.');return;}if(f.homeScore!==''&&f.homeScore===f.awayScore&&!f.winnerTeamId){this.notify('En una eliminatoria empatada, indicá quién pasó por penales.');return;}try{await this.data.savePostseasonCupMatch({cupId:cup.id,roundNumber:Number(f.roundNumber),matchNumber:Number(f.matchNumber),date:f.date||null,time:f.time||null,homeTeamId:f.homeTeamId,awayTeamId:f.awayTeamId,homeScore:f.homeScore===''?null:Number(f.homeScore),awayScore:f.awayScore===''?null:Number(f.awayScore),winnerTeamId:f.homeScore!==''&&f.homeScore===f.awayScore?f.winnerTeamId:null,venue:f.venue},this.cupMatchEdit[cup.id]);this.postseasonCups=await this.data.loadPostseasonCups(this.activeTournamentId);this.ensureCupMatchForms();this.cupMatchEdit[cup.id]='';this.cupMatchForms[cup.id]={roundNumber:1,matchNumber:cup.matches.filter(m=>m.roundNumber===1).length+1,homeTeamId:'',awayTeamId:'',homeScore:'',awayScore:'',winnerTeamId:'',date:'',time:'',venue:''};this.notify('Cruce de copa guardado. El campeón de la final se actualiza automáticamente.');}catch(error){this.dashboardError=this.errorText(error);}}
  async deleteCupMatch(id:string):Promise<void>{try{await this.data.deletePostseasonCupMatch(id);this.postseasonCups=await this.data.loadPostseasonCups(this.activeTournamentId);this.ensureCupMatchForms();this.notify('Cruce de copa eliminado.');}catch(error){this.dashboardError=this.errorText(error);}}
  private errorText(error:unknown):string{
    const message=error instanceof Error?error.message:(error as {message?:string})?.message||'Ocurrió un error al comunicarse con Supabase.';
    if(message.includes('null value in column "tournament_id"'))return 'No estaba seleccionado el torneo al guardar. Actualizá el panel y elegí un torneo; si sigue pasando, ejecutá la última versión de supabase/schema.sql.';
    if(message.includes('Could not find the table')||message.includes('schema cache'))return 'No encuentro las tablas. Ejecutá la última versión de supabase/schema.sql en el SQL Editor de tu proyecto.';
    if(message.toLowerCase().includes('bucket not found'))return 'Falta el bucket de imágenes del torneo. Volvé a ejecutar la última versión de supabase/schema.sql.';
    if(message.includes('ya tiene sus dos torneos'))return message;
    return message;
  }
  private scorerErrorText(error:unknown):string{
    const message=error instanceof Error?error.message:(error as {message?:string})?.message||'';
    if(message.includes('tournament_scorers')||message.includes('PGRST205'))return 'Supabase todavía no tiene la tabla de goleadores. Ejecutá supabase/migrations/20261110_tournament_scorers.sql en el SQL Editor del proyecto y volvé a cargar el panel.';
    return this.errorText(error);
  }
  private notify(message:string):void{this.toast=message;setTimeout(()=>this.toast='',2500);}
  private withTimeout<T>(operation:Promise<T>,milliseconds:number,message:string):Promise<T>{
    let timer:ReturnType<typeof setTimeout>;
    return Promise.race([operation,new Promise<T>((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),milliseconds);})])
      .finally(()=>clearTimeout(timer));
  }
  private static localDateTime():string{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16);}
  private localDateTime():string{return AdminPage.localDateTime();}
  private toLocalDateTime(value:string):string{const d=new Date(value);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16);}
}
