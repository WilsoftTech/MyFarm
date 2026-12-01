import { beforeEach,it,expect,vi } from 'vitest';
import {render,screen,cleanup,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {CommandForm} from '@/components/cooperatives/command-form';
import {ProfileWorkspace,fieldChoices} from '@/components/economic-profile/workspace';
import {buildEconomicProfile} from '@/modules/economic-profile/domain/profile';
const navigation=vi.hoisted(()=>({refresh:vi.fn(),push:vi.fn()}));vi.mock('next/navigation',()=>({useRouter:()=>navigation}));
beforeEach(()=>{vi.restoreAllMocks();sessionStorage.clear();navigation.refresh.mockClear();Object.defineProperty(navigator,'onLine',{configurable:true,value:true});});
const actor=crypto.randomUUID(),snapshotId=crypto.randomUUID();
function form(){return <CommandForm actorId={actor} title="Share profile" endpoint="/api/v1/economic-profile" fixed={{type:'GRANT',snapshotId,expectedContentHash:'a'.repeat(64),recipientId:crypto.randomUUID(),recipientLabel:'Named reviewer',purpose:'Review recorded history',expiresAt:'2026-12-01T00:00:00Z'}} fields={[{name:'fields',label:'Selected information',type:'checkboxes',options:fieldChoices}]}/>;}
it('requires explicit field selection and separately reviews friendly names before saving',async()=>{
 const fetcher=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response('{}',{status:200})),user=userEvent.setup();render(form());await user.click(screen.getByRole('button',{name:'Review details'}));expect(fetcher).not.toHaveBeenCalled();expect(screen.queryByRole('button',{name:'Confirm and save'})).not.toBeInTheDocument();
 await user.click(screen.getByRole('checkbox',{name:fieldChoices[1].label}));await user.click(screen.getByRole('button',{name:'Review details'}));expect(screen.getByRole('heading',{name:'Confirm this exact review'})).toBeVisible();expect(screen.getAllByText(fieldChoices[1].label).length).toBeGreaterThan(1);await user.click(screen.getByRole('button',{name:'Confirm and save'}));await waitFor(()=>expect(navigation.refresh).toHaveBeenCalledOnce());expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).fields).toEqual(['FINANCES']);
});
it('recovers the same selected-field request after response loss and reload',async()=>{
 const fetcher=vi.spyOn(globalThis,'fetch').mockRejectedValueOnce(new TypeError('lost response')).mockResolvedValueOnce(new Response('{}',{status:200})),user=userEvent.setup(),element=form();render(element);await user.click(screen.getByRole('checkbox',{name:fieldChoices[2].label}));await user.click(screen.getByRole('checkbox',{name:fieldChoices[1].label}));await user.click(screen.getByRole('button',{name:'Review details'}));await user.click(screen.getByRole('button',{name:'Confirm and save'}));await screen.findByText(/Connection interrupted/);cleanup();render(element);await screen.findByText(/Recovered this tab/);await user.click(screen.getByRole('button',{name:'Confirm and save'}));await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(2));expect(fetcher.mock.calls[0][1]?.body).toBe(fetcher.mock.calls[1][1]?.body);
});
it('renders unknown history and the approved four windows without illustrative farmer values',()=>{
 const body=buildEconomicProfile({farmId:crypto.randomUUID(),farmName:'My recorded farm',asOfDay:'2026-11-30',records:[],seasons:[],cycles:[],harvests:[],operations:[],production:[]});render(<ProfileWorkspace view={{kind:'SNAPSHOT',actorId:actor,snapshot:{id:snapshotId,createdAt:'2026-11-30T00:00:00Z',asOfDay:body.asOfDay,contentHash:'a'.repeat(64)},body,sourceHash:'b'.repeat(64),sourceCheckpoint:'recorded-checkpoint',consents:[],nextCursor:null}}/>);
 expect(screen.getByRole('heading',{name:'2026 year to date'})).toBeVisible();expect(screen.getByText(/Operating years: unknown/)).toBeVisible();expect(screen.getByText(/Unknown: no verified loan/)).toBeVisible();expect(screen.queryByText('34%')).not.toBeInTheDocument();expect(screen.queryByText('18200000')).not.toBeInTheDocument();
});
