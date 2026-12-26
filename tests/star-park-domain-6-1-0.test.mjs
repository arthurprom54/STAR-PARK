import test from 'node:test';
import assert from 'node:assert/strict';
import {applicationWasApproved, memberAccountEligible} from '../lib/star-park-domain.mjs';

const approvedApplication={
  id:'application-1',status:'ACTIVE',playerTag:'#PYLQG',
  history:[
    {status:'PENDING'},
    {status:'IN_REVIEW'},
    {status:'APPROVED'},
    {status:'AWAITING_WHATSAPP'},
    {status:'ACTIVE'},
  ],
};
const activeMember={id:'member-1',status:'ACTIVE',applicationId:'application-1',playerTag:'PYLQG'};

test('candidatura administrativa ativa com aprovação explícita libera elegibilidade de conta',()=>{
  assert.equal(applicationWasApproved(approvedApplication),true);
  assert.equal(memberAccountEligible(activeMember,[approvedApplication]),true);
});

test('membro sem candidatura vinculada não pode solicitar conta',()=>{
  assert.equal(memberAccountEligible({...activeMember,applicationId:null},[approvedApplication]),false);
});

test('7.6.8: tag divergente por correção antiga não rompe o vínculo pelo applicationId',()=>{
  assert.equal(memberAccountEligible({...activeMember,playerTag:'QRGPL'},[approvedApplication]),true);
});

test('candidatura rejeitada não libera conta mesmo com histórico anterior de aprovação',()=>{
  const rejected={...approvedApplication,history:[...approvedApplication.history,{status:'REJECTED'}]};
  assert.equal(applicationWasApproved(rejected),false);
  assert.equal(memberAccountEligible(activeMember,[rejected]),false);
});
