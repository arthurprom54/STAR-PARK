import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeClubProfile, findDepartedClubMembers, appendClubTrophyPoint } from '../lib/clubs.mjs';

test('normaliza perfil e lista do clube sem duplicar tags', () => {
  const club = normalizeClubProfile(
    { name:'Star Park', tag:'#ABC123', badgeId:7, type:'inviteOnly', requiredTrophies:12000, trophies:987654, description:'Clube oficial' },
    { items:[
      { name:'Jogador 2', tag:'#XYZ789', trophies:45000, role:'senior' },
      { name:'Jogador 1', tag:'#ABC234', trophies:50000, role:'president' },
      { name:'Nome atualizado', tag:'#XYZ789', trophies:46000, role:'senior' },
    ] },
    'ABC123',
  );
  assert.equal(club.name,'Star Park');
  assert.equal(club.tag,'ABC123');
  assert.equal(club.badgeId,7);
  assert.equal(club.trophies,987654);
  assert.equal(club.memberCapacity,30);
  assert.equal(club.members.length,2);
  assert.equal(club.members.find(member=>member.tag==='XYZ789').name,'Nome atualizado');
});

test('registra apenas jogadores que desapareceram da fotografia anterior', () => {
  const previous=[{tag:'#AAA111',name:'Permaneceu'},{tag:'#BBB222',name:'Saiu'},{tag:'#CCC333',name:'Também saiu'}];
  const current=[{tag:'AAA111',name:'Permaneceu atualizado'},{tag:'DDD444',name:'Entrou'}];
  assert.deepEqual(findDepartedClubMembers(previous,current).map(member=>member.tag).sort(),['BBB222','CCC333']);
});

test('guarda apenas mudanças de troféus e diferencia aumento e queda', () => {
  let history=[];
  history=appendClubTrophyPoint(history,100000,'2026-01-01T00:00:00.000Z');
  history=appendClubTrophyPoint(history,102500,'2026-01-02T00:00:00.000Z');
  history=appendClubTrophyPoint(history,102500,'2026-01-03T00:00:00.000Z');
  history=appendClubTrophyPoint(history,99500,'2026-01-04T00:00:00.000Z');
  assert.equal(history.length,3);
  assert.equal(history[1].delta,2500);
  assert.equal(history[1].direction,'up');
  assert.equal(history[2].delta,-3000);
  assert.equal(history[2].direction,'down');
});
