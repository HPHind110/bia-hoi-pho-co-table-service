// Browser regression tests. Only the disposable runner may start this test.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const url = process.argv[2];
const dir = process.env.B3_EVIDENCE_DIR;
assert.ok(/^http:\/\/127\.0\.0\.1:\d+$/.test(url) && process.env.PHASE1_URL === url);
assert.ok(path.basename(dir).startsWith('phase1-'));
const executablePath = [process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && fs.existsSync(p));
const browser = await chromium.launch({ executablePath, headless: true, args: ['--disable-gpu'] });
const issues = [];
const sizes = [[390,844],[768,1024],[1366,768],[1920,1080]];

async function login(name) {
  const page = await browser.newPage();
  page.on('pageerror', e => issues.push(e.message));
  page.setDefaultTimeout(9000);
  await page.goto(url);
  await page.evaluate(() => localStorage.setItem('bia_hoi_pho_co_api_config_v2',
    JSON.stringify({mode: 'MOCK', baseUrl:'http://invalid.invalid'})));
  await page.reload();
  await page.getByRole('button', { name, exact:true }).click();
  await page.locator('.topbar').waitFor();
  return page;
}

async function layouts(page, name) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const result = await page.evaluate(() => ({
      width:document.documentElement.scrollWidth,
      modal: [...document.querySelectorAll('.modal-box')].every(m => {
        const b=m.getBoundingClientRect();
        return b.top>=0 && b.bottom<=innerHeight && b.right<=innerWidth;
      })
    }));
    assert.ok(result.width <= width && result.modal, name + ' ' + width + ' ' + JSON.stringify(result));
    assert.doesNotMatch(await page.locator('body').innerText(), /UC-\d|QT-\d|Backend B1|MOCK DATA|LIVE API/);
    if (width === 768 || width === 1920 || width === 390)
      await page.screenshot({path:path.join(dir, name+'-'+width+'.png')});
  }
  console.log('PASS layout', name, sizes);
}

try {
  const waiter = await login('Phục vụ 1');
  await waiter.locator('.table-card').first().waitFor();
  assert.equal(await waiter.locator('.table-card').count(),25);
  await waiter.getByRole('button',{name:'Đóng thông báo'}).click();
  await layouts(waiter,'floor');
  await waiter.locator('.table-card').first().getByRole('button',{name:'Mở bàn'}).click();
  await layouts(waiter,'open');
  await waiter.getByRole('button',{name:'Xác nhận Mở bàn'}).click();
  await waiter.locator('.menu-card').first().getByRole('button',{name:'Chọn'}).click();
  await waiter.reload();
  const qty = waiter.locator('#cart input[type=number]');
  await qty.waitFor();
  assert.equal(await qty.inputValue(),'1');
  await layouts(waiter,'cart');
  await waiter.context().setOffline(true);
  await waiter.locator('.connection').waitFor();
  await waiter.context().setOffline(false);
  await waiter.locator('.connection').waitFor({state:'hidden'});
  assert.equal(await qty.inputValue(),'1');
  let count=0;
  let delayed;
  const entered = new Promise(resolve => { delayed=resolve; });
  let release;
  const gate = new Promise(resolve => { release=resolve; });
  await waiter.route('**/orders/*/items', async route => {
    count++; delayed(); await gate; await route.continue();
  });
  const submit = waiter.getByRole('button',{name:'Xác nhận gọi món'});
  await submit.evaluate(b => { b.click(); b.click(); });
  await entered;
  assert.ok(await submit.isDisabled());
  release();
  await waiter.getByText(/Bia hơi Hà Nội .*× 1/).first().waitFor();
  assert.equal(count,1);
  console.log('PASS demo ignores mock override, toast close, reload cart, offline/recovery, double click -> one POST');

  const headers = {};
  async function api(role, method, resource, data) {
    const r = await waiter.request.fetch(url+'/api/'+resource, {method, data, headers:headers[role] || {}});
    assert.ok(r.ok(), resource+' '+r.status());
    return (await r.json()).data;
  }
  for (const name of ['waiter','kitchen','cashier']) {
    const auth=await api('', 'POST','auth/login',{username:name+'_demo',password:'123456'});
    headers[name]={Authorization:'Bearer '+auth.token};
  }
  for (const t of [2,3]) {
    const {order_id}=await api('waiter','POST','tables/'+t+'/open',{guest_count:2});
    const {created_items}=await api('waiter','POST','orders/'+order_id+'/items',{items:[{menu_item_id:1,quantity:t}]});
    const path='order-items/'+created_items[0].id;
    for (const status of ['PREPARING','READY']) await api('kitchen','PATCH',path+'/status',{status});
    await api('waiter','PATCH',path+'/serve');
    await api('cashier','POST','orders/'+order_id+'/invoice',{discount_amount:0});
  }
  const cashier = await login('Thu ngân');
  const table = n => cashier.getByRole('button',{name:new RegExp('T1-0'+n)});
  const amount = cashier.locator('form').nth(1).locator('input[type=number]');
  await table(3).click();
  await amount.waitFor();
  assert.equal(await amount.inputValue(),'45000');
  await layouts(cashier,'billing');
  let oldRequest, releaseOld;
  const reached = new Promise(resolve => { oldRequest=resolve; });
  const hold = new Promise(resolve => { releaseOld=resolve; });
  await cashier.route('**/invoices/1', async route => {
    const response = await route.fetch();
    oldRequest(); await hold;
    await route.fulfill({response}).catch(()=>{});
  });
  await table(2).click();
  await reached;
  await table(3).click();
  assert.equal(await amount.count(),0);
  releaseOld();
  await amount.waitFor();
  assert.equal(await amount.inputValue(),'45000');
  await table(2).click();
  await amount.waitFor();
  assert.equal(await amount.inputValue(),'30000');
  await cashier.reload();
  await amount.waitFor();
  assert.equal(await amount.inputValue(),'30000');
  console.log('PASS delayed invoice 1, switch 3 -> 2 -> 3 -> 2, reload, amounts 45000 and 30000');

  await waiter.locator('.menu-card').first().getByRole('button',{name:'Chọn'}).click();
  fs.writeFileSync(path.join(dir,'stop.request'),'stop');
  await waiter.locator('.connection').waitFor();
  await waiter.screenshot({path:path.join(dir,'stopped.png')});
  fs.writeFileSync(path.join(dir,'start.request'),'start');
  await waiter.locator('#login-username').waitFor({timeout:20000});
  await waiter.getByRole('button',{name:'Phục vụ 1',exact:true}).click();
  await waiter.locator('.table-card',{hasText:'T1-01'}).getByRole('button',{name:/Gọi món/}).click();
  await qty.waitFor();
  assert.equal(await qty.inputValue(),'1');
  assert.equal(count,1);
  assert.deepEqual(issues,[]);
  console.log('PASS backend stopped/restarted, in-memory token expired, sign in again, recover draft, no write replay');
} finally {
  await browser.close();
}
