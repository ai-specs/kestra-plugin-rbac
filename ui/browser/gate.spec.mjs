import {test,expect} from '@playwright/test'
import {cases} from './matrix.mjs'
const paths={group:'application-groups',user:'users',permission:'application-groups/team/applications/~Y2xpZW50',subject:'application-groups/team/scope-grants'}
const root=page=>page.locator('#plugin')
const by=(page,id)=>root(page).locator(`[data-test="${id}"]`)
const drawer=(page,kind)=>by(page,`drawer-${kind}`)
async function boot(page,row,{path='application-groups',state='normal',holdCanonical='',aiGrant='',namespaceGrant=''}={}){
  await page.setViewportSize({width:row.width,height:900})
  await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'})
  await page.goto('/?'+new URLSearchParams({theme:row.theme,locale:row.locale,path,state,holdCanonical,aiGrant,namespaceGrant}))
  await page.waitForFunction(()=>window.fixture?.ready)
  if(state==='normal'||state==='empty')await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','false')
}
async function text(page,key){return page.evaluate(key=>window.fixture.messages[key],key)}
async function openDrawer(page,kind){
  const trigger=kind==='group'?root(page).locator('.management-toolbar button'):by(page,kind==='user'?'user-create':kind==='permission'?'permission-add':'subject-add')
  await trigger.click();await expect(drawer(page,kind)).toBeVisible();return trigger
}
async function dirty(page,kind){
  const d=drawer(page,kind)
  if(kind==='subject'){
    await d.locator('.kel-select__wrapper').first().click()
    await root(page).locator('[role=option]').filter({hasText:'bob'}).click()
  }else await d.locator('input').first().fill('fixture-draft')
}
async function fillValid(page,kind){
  const d=drawer(page,kind)
  if(kind==='group'){await d.locator('input').nth(0).fill('created-fixture');await d.locator('input').nth(1).fill('Created fixture')}
  if(kind==='user')await d.locator('input[name=username]').fill('created-fixture')
  if(kind==='permission'){await d.locator('[name=permission-key]').fill('new');await d.locator('[name=permission-name]').fill('New permission')}
  if(kind==='subject')await dirty(page,kind)
}
async function styleSnapshot(locator){return locator.evaluate(node=>{
  const properties=['backgroundColor','color','fontFamily','fontSize','fontWeight','paddingTop','paddingRight','paddingBottom','paddingLeft','borderRadius','marginTop','marginRight','marginBottom','marginLeft','lineHeight','columnGap','rowGap','alignItems','justifyContent','borderTopColor','boxShadow']
  const style=selector=>{const element=selector?node.querySelector(selector):node;if(!element)throw new Error('Missing style target '+selector);const css=getComputedStyle(element);return Object.fromEntries(properties.map(key=>[key,css[key]]))}
  return {panel:style(''),header:style('.kel-drawer__header'),body:style('.kel-drawer__body'),footer:style('.kel-drawer__footer'),
    icons:[...node.querySelectorAll('.kel-drawer__header svg')].map(svg=>({viewBox:svg.getAttribute('viewBox'),paths:[...svg.querySelectorAll('path')].map(path=>path.getAttribute('d')),width:Number(svg.getBoundingClientRect().width.toFixed(2)),height:Number(svg.getBoundingClientRect().height.toFixed(2))})),
    save:style('[data-test$="save"]'),saveIcon:style('[data-test$="save"] .kel-icon')}
})}
async function assertFocus(page,d){
  await page.keyboard.press('Tab')
  expect(await d.evaluate(node=>node.contains(node.getRootNode().activeElement))).toBe(true)
  for(let i=0;i<12;i++)await page.keyboard.press('Tab')
  expect(await d.evaluate(node=>node.contains(node.getRootNode().activeElement))).toBe(true)
  for(let i=0;i<12;i++)await page.keyboard.press('Shift+Tab')
  expect(await d.evaluate(node=>node.contains(node.getRootNode().activeElement))).toBe(true)
}
// Keep one exact popup across close/reopen. A broad :visible locator can change
// identity, and visible alone does not mean the native entering transition ended.
async function filterPopupState(page,id){
  return root(page).evaluate((container,id)=>{
    const shadow=container.shadowRoot,trigger=shadow.querySelector('.customize-button'),node=shadow.getElementById(id)
    const transitions=node?[...node.classList].filter(name=>/-(?:enter|leave)-(?:from|active|to)$/.test(name)):[]
    const animations=node?node.getAnimations({subtree:true}).filter(animation=>animation.pending || animation.playState==='running'):[]
    const css=node?getComputedStyle(node):null
    return {id,triggerDescription:trigger?.getAttribute('aria-describedby'),scrollY:window.scrollY,
      exists:Boolean(node),ariaHidden:node?.getAttribute('aria-hidden')??null,classes:node?.className??null,
      transitions,runningAnimations:animations.length,
      visible:Boolean(node&&node.getClientRects().length&&css.display!=='none'&&css.visibility!=='hidden'),
      owned:Boolean(node&&node.getRootNode()===shadow&&node.closest('.extension-portals')),
      referenceHidden:node?.getAttribute('data-popper-reference-hidden')??null,
      rect:node?node.getBoundingClientRect().toJSON():null}
  },id)
}
async function stableFilterPopup(page,id){
  await expect.poll(async()=>{
    const state=await filterPopupState(page,id)
    return state.transitions.length===0&&state.runningAnimations===0
  },{message:'Exact filter popup must finish its native enter/leave before the next action'}).toBe(true)
  return filterPopupState(page,id)
}
async function ownedFilterPopup(page,trigger,expectedId){
  await expect(trigger).toHaveAttribute('aria-describedby',/^\S+$/)
  const id=await trigger.getAttribute('aria-describedby')
  if(expectedId!==undefined)expect(id,'Reopening keeps the same native popup identity').toBe(expectedId)
  const popup=root(page).locator(`[id=${JSON.stringify(id)}]`)
  await expect(popup).toHaveCount(1)
  await expect(popup).toHaveClass(/\bkel-popover\b/)
  await expect(popup.locator('.filters-panel')).toHaveCount(1)
  const state=await stableFilterPopup(page,id)
  expect(state.owned,'Filter popup stays in the extension portal').toBe(true)
  expect(state.visible).toBe(true)
  expect(state.ariaHidden).toBe('false')
  expect(state.triggerDescription).toBe(id)
  return {id,popup}
}
async function geometry(locator,width){const box=await locator.boundingBox();expect(box).toBeTruthy();expect(box.x).toBeGreaterThanOrEqual(-1);expect(box.x+box.width).toBeLessThanOrEqual(width+1);return box}
async function canonicalPending(page,prefix){
  await expect.poll(()=>page.evaluate(prefix=>window.fixture.navigations.some(item=>item.target.startsWith(prefix)&&item.status==='pending'),prefix)).toBe(true)
}
async function observeDetail(page,selector){
  await root(page).evaluate((container,selector)=>{
    const shadow=container.shadowRoot,node=shadow.querySelector(selector)
    if(!node)throw new Error('Authorized detail missing before canonical acknowledgement')
    const state={removed:false,frames:[],running:true,node}
    const sample=()=>{
      const css=getComputedStyle(node),rect=node.getBoundingClientRect()
      state.frames.push({connected:node.isConnected,display:css.display,visibility:css.visibility,width:rect.width,height:rect.height})
      if(state.running)requestAnimationFrame(sample)
    }
    const observer=new MutationObserver(records=>{for(const record of records)for(const removed of record.removedNodes)if(removed===node||removed.contains?.(node))state.removed=true})
    observer.observe(shadow,{childList:true,subtree:true})
    state.stop=()=>{state.running=false;observer.disconnect();return {removed:state.removed,same:shadow.querySelector(selector)===node,frames:state.frames}}
    window.detailContinuity=state;requestAnimationFrame(sample)
  },selector)
}
async function assertContinuity(page,info){
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  const observed=await page.evaluate(()=>window.detailContinuity.stop())
  await info.attach('canonical-detail-continuity',{body:JSON.stringify(observed,null,2),contentType:'application/json'})
  expect(observed.removed).toBe(false);expect(observed.same).toBe(true);expect(observed.frames.length).toBeGreaterThan(0)
  for(const frame of observed.frames){expect(frame.connected).toBe(true);expect(frame.display).not.toBe('none');expect(frame.visibility).toBe('visible');expect(frame.width).toBeGreaterThan(0);expect(frame.height).toBeGreaterThan(0)}
}
for(const row of cases)test(row.id,async({page,context},info)=>{
  const unexpected=[]
  page.on('pageerror',error=>unexpected.push('page: '+error.stack))
  page.on('console',message=>{if(message.type()==='error'||message.type()==='warning')unexpected.push('console '+message.type()+': '+message.text())})
  page.on('requestfailed',request=>unexpected.push('request: '+request.url()+' '+request.failure()?.errorText))
  page.on('response',response=>{if(response.status()>=400)unexpected.push('response: '+response.status()+' '+response.url())})
  try {
    const behavior=row.behavior,match=/^drawer-(group|user|permission|subject)-(.+)$/.exec(behavior)
    if(behavior.startsWith('namespace-')) {
      await boot(page,row,{path:paths.permission,namespaceGrant:behavior==='namespace-legacy-domain'?'legacy':'signed'})
      await by(page,'permission-edit').first().click();const d=drawer(page,'permission');await expect(d).toBeVisible()
      const input=d.locator('[name=grant-namespace]'),range=d.locator('[data-test=namespace-range]')
      await expect(input).toHaveValue('!company.*');await expect(range).toHaveText((await text(page,'namespaceComplementTree')).replace('{namespace}','company'))
      await expect(d.locator('[data-test=namespace-complement-help]')).toHaveText(await text(page,'namespaceComplementHelp'))
      if(behavior==='namespace-legacy-domain') {
        await expect(d.locator('[data-test=legacy-business-warning]')).toHaveText(await text(page,'legacyBusinessWarning'))
        await d.locator('[name=permission-name]').fill('Legacy record preserved')
      } else if(behavior==='namespace-invalid-no-write') {
        await input.fill('!company.');await d.locator('[data-test=drawer-save]').click()
        await expect(d).toBeVisible();await expect(d.locator('[data-test=request-error]')).toBeVisible()
        expect(await page.evaluate(()=>window.fixture.requests.filter(r=>r.method!=='GET').length)).toBe(0)
        await input.fill('!company')
      } else {
        await input.fill('!company');await expect(range).toHaveText((await text(page,'namespaceComplementExact')).replace('{namespace}','company'))
        await input.fill('company');await expect(range).toHaveText((await text(page,'namespaceIncludeExact')).replace('{namespace}','company'))
        await input.fill('company.*');await expect(range).toHaveText((await text(page,'namespaceIncludeTree')).replace('{namespace}','company'))
        await input.fill('!company')
      }
      await d.locator('[data-test=drawer-save]').click();await expect(d).toBeHidden()
      const body=await page.evaluate(()=>JSON.parse(window.fixture.requests.find(r=>r.method==='PUT'&&r.route.endsWith('/permissions/read')).body))
      expect(body.grants[0].namespace).toBe(behavior==='namespace-legacy-domain'?'!company.*':'!company');expect(body.grants[0]).not.toHaveProperty('descendants');expect(body.grants[0].actions).toEqual(['READ','LIST']);expect(body.grants[0].ids).toEqual(['a'])
      if(behavior==='namespace-legacy-domain')expect(body.managementGrants[0].domain).toBe('BUSINESS_INSTANCE')
      await by(page,'permission-edit').first().click();await expect(drawer(page,'permission').locator('[name=grant-namespace]')).toHaveValue(behavior==='namespace-legacy-domain'?'!company.*':'!company')
      await expect.poll(async()=>{const box=await drawer(page,'permission').boundingBox();return box?box.x+box.width:Infinity}).toBeLessThanOrEqual(row.width+1)
      await geometry(drawer(page,'permission'),row.width)
    }else if(behavior==='ai-legacy-native-preserve'){
      await boot(page,row,{path:paths.permission,aiGrant:'legacy'})
      await by(page,'permission-edit').first().click()
      const d=drawer(page,'permission');await expect(d).toBeVisible()
      await expect(d.locator('[name=grant-namespace]')).toHaveValue('company.*')
      await expect(d).toContainText(await text(page,'aiLegacyRange'))
      await d.locator('[name=permission-name]').fill('Legacy AI preserved')
      await d.locator('[data-test=drawer-save]').click()
      await expect.poll(()=>page.evaluate(()=>window.fixture.requests.filter(item=>item.method==='PUT'&&item.route.endsWith('/permissions/read')).length)).toBe(1)
      const body=await page.evaluate(()=>window.fixture.requests.find(item=>item.method==='PUT'&&item.route.endsWith('/permissions/read')).body)
      expect(JSON.parse(body).grants).toEqual([{scope:'NAMESPACE',tenant:'main',namespace:'company.*',resource:'AI',actions:['READ','LIST','UPDATE','EXECUTE'],ids:['old'],allIds:false}])
    }else if(behavior==='ai-tenant-native-edit'){
      await boot(page,row,{path:paths.permission,aiGrant:'true'})
      await openDrawer(page,'permission');const d=drawer(page,'permission')
      await d.locator('[name=permission-key]').fill('ai-entry');await d.locator('[name=permission-name]').fill('AI entry')
      await d.locator('[data-test=add-grant]').click()
      const resourceSelect=d.locator('.grant .kel-select__wrapper')
      await resourceSelect.click()
      const resourceInput=resourceSelect.locator('[role=combobox]')
      await expect(resourceInput).toHaveAttribute('aria-controls',/^\S+$/)
      const listboxId=await resourceInput.getAttribute('aria-controls')
      const listbox=root(page).locator(`[id=${JSON.stringify(listboxId)}]`)
      const popup=listbox.locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," kel-select__popper ")]')
      const aiOption=popup.locator('[role=option]').filter({hasText:/^AI$/})
      await expect.poll(()=>popup.evaluate(node=>
        ![...node.classList].some(name=>/-(?:enter|leave)-(?:from|active|to)$/.test(name))&&
        !node.getAnimations({subtree:true}).some(animation=>animation.pending||animation.playState==='running')
      )).toBe(true)
      // Native scrollIntoView can scroll the document as well as the option list.
      // Let this exact popup compensate its absolute position before clicking;
      // click's own stability check runs before its implicit scroll, not after it.
      await aiOption.scrollIntoViewIfNeeded()
      let previousLayout,stableLayouts=0
      const layouts=[]
      await expect.poll(async()=>{
        const layout=await aiOption.evaluate(async node=>{
          await new Promise(resolve=>requestAnimationFrame(resolve))
          const popup=node.closest('.kel-select__popper')
          return {popupId:popup.id,scrollY:window.scrollY,
            popup:popup.getBoundingClientRect().toJSON(),option:node.getBoundingClientRect().toJSON(),
            transitions:[...popup.classList].filter(name=>/-(?:enter|leave)-(?:from|active|to)$/.test(name)),
            runningAnimations:popup.getAnimations({subtree:true}).filter(animation=>animation.pending||animation.playState==='running').length}
        })
        layouts.push(layout)
        const current=JSON.stringify(layout)
        stableLayouts=current===previousLayout&&layout.runningAnimations===0&&layout.transitions.length===0?stableLayouts+1:0
        previousLayout=current
        return stableLayouts>=2
      },{message:'Resource popup and AI option must settle after native scrolling'}).toBe(true)
      await info.attach('ai-resource-popup-layouts',{body:JSON.stringify(layouts,null,2),contentType:'application/json'})
      await aiOption.click()
      await expect(d.locator('[name=grant-namespace]')).toHaveCount(0)
      await info.attach('ai-resource-selected-state',{body:JSON.stringify({listboxId,
        resource:await resourceSelect.innerText(),expanded:await resourceInput.getAttribute('aria-expanded'),
        namespaceFields:await d.locator('[name=grant-namespace]').count(),grant:await d.locator('.grant').first().innerText()
      },null,2),contentType:'application/json'})
      const grant=d.locator('.grant').first()
      await expect(grant.locator('.kel-checkbox')).toHaveCount(2)
      await grant.locator('.kel-checkbox').filter({hasText:'READ'}).click()
      await grant.locator('.kel-checkbox').filter({hasText:'EXECUTE'}).click()
      await d.locator('[data-test=add-grant]').click()
      const extensionGrant=d.locator('.grant').nth(1)
      await extensionGrant.locator('.kel-select__wrapper').click()
      await root(page).getByRole('option',{name:'EXTENSION_ROUTE',exact:true}).last().click()
      await extensionGrant.locator('[name=grant-namespace]').fill('company.*')
      await extensionGrant.locator('textarea').fill('amis-apps\nother-capability')
      await expect(extensionGrant.locator('.kel-checkbox')).toHaveCount(1)
      await expect(extensionGrant.locator('.kel-checkbox')).toContainText('EXECUTE')
      await expect(extensionGrant).not.toContainText(await text(page,'allIds'))
      await d.locator('[data-test=drawer-save]').click()
      await expect.poll(()=>page.evaluate(()=>window.fixture.requests.filter(item=>item.method==='POST'&&item.route.endsWith('/permissions')).length)).toBe(1)
      const body=await page.evaluate(()=>window.fixture.requests.find(item=>item.method==='POST'&&item.route.endsWith('/permissions')).body)
      expect(JSON.parse(body).grants).toEqual([
        {scope:'TENANT',tenant:'main',namespace:null,resource:'AI',actions:['READ','EXECUTE'],ids:[],allIds:true},
        {scope:'NAMESPACE',tenant:'main',namespace:'company.*',resource:'EXTENSION_ROUTE',actions:['EXECUTE'],ids:['amis-apps','other-capability'],allIds:false}
      ])
    }else if(match){
      const [,kind,action]=match;await boot(page,row,{path:paths[kind]});
      if(action==='draft-backdrop-history'){await page.evaluate(()=>window.fixture.navigate('application-groups/team'));await expect(by(page,'group-detail')).toBeVisible();await page.evaluate(path=>window.fixture.navigate(path),paths[kind]);await expect(by(page,'group-detail')).toBeHidden();await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','false')}
      const trigger=await openDrawer(page,kind),d=drawer(page,kind)
      await expect(d.locator('[data-test=drawer-save]')).toHaveText(await text(page,'save'))
      await expect.poll(async()=>{const box=await d.boundingBox();return box ? box.x+box.width : Infinity}).toBeLessThanOrEqual(row.width+1)
      await geometry(d,row.width)
      if(action==='native-style'){
        const actual=await styleSnapshot(d)
        await page.evaluate(()=>window.fixture.reference())
        const reference=page.locator('#reference').locator('[data-test=native-reference]');await expect(reference).toBeVisible()
        const expected=await styleSnapshot(reference)
        expect(actual).toEqual(expected)
        await info.attach('native-style-comparison',{body:JSON.stringify({actual,expected},null,2),contentType:'application/json'})
        await page.evaluate(()=>window.fixture.reference(false))
        await expect(d.locator('form')).toHaveClass(/ks-horizontal/)
        const save=d.locator('[data-test=drawer-save]');expect(await save.getAttribute('form')).toBe(await d.locator('form').getAttribute('id'))
        await expect(save.locator('svg')).toBeVisible()
      }else if(action==='focus-close-reopen'){
        await assertFocus(page,d);await page.keyboard.press('Escape');await expect(d).toBeHidden()
        await expect(trigger).toBeFocused();await trigger.press('Enter');await expect(d).toBeVisible()
        await d.locator('.kel-drawer__close-btn').click();await expect(d).toBeHidden();await expect(trigger).toBeFocused()
      }else if(action==='draft-backdrop-history'){
        await dirty(page,kind)
        await d.locator('.kel-drawer__close-btn').click();const confirm=by(page,'discard-confirm');await expect(confirm).toBeVisible()
        await confirm.getByRole('button',{name:await text(page,'cancel'),exact:true}).click();await expect(confirm).toBeHidden();await expect(d).toBeVisible()
        await page.goBack();await expect(confirm).toBeVisible()
        await page.keyboard.press('Escape');await expect(confirm).toBeHidden();await expect(d).toBeVisible()
        // Native backdrop, using its actual rendered geometry rather than a synthetic DOM event.
        const box=await d.boundingBox();if(box.x>2)await page.mouse.click(1,450);else await d.locator('.kel-drawer__close-btn').click()
        await expect(confirm).toBeVisible();await confirm.getByRole('button',{name:await text(page,'discard'),exact:true}).click();await expect(d).toBeHidden()
        await trigger.click();await expect(d).toBeVisible()
        if(kind!=='subject')await expect(d.locator('input').first()).toHaveValue('')
      }else{
        await fillValid(page,kind);const before=await d.locator('input').evaluateAll(nodes=>nodes.map(node=>node.value))
        const maximize=d.locator('.kel-drawer__header button').first();await maximize.click();await expect(d).toHaveClass(/full-screen/);await maximize.click();await expect(d).not.toHaveClass(/full-screen/)
        await page.evaluate(()=>window.fixture.holdWrites());await d.locator('[data-test=drawer-save]').click()
        await expect(d).toHaveAttribute('aria-busy','true');await expect(d.locator('[data-test=drawer-save]')).toBeDisabled();await expect(d.locator('.kel-drawer__close-btn')).toHaveCount(0)
        await expect(d.locator('[data-test=drawer-save]')).toHaveText(await text(page,'loading'))
        await maximize.click();await expect(d).toHaveClass(/full-screen/)
        expect(await d.locator('input').evaluateAll(nodes=>nodes.map(node=>node.value))).toEqual(before)
        for(const input of await d.locator('input,textarea').all())await expect(input).toBeDisabled()
        await page.keyboard.press('Escape');await expect(d).toBeVisible()
        expect(await page.evaluate(()=>window.fixture.requests.filter(request=>request.method!=='GET').length)).toBe(1)
        await page.evaluate(()=>window.fixture.releaseSave());await expect(d).toBeHidden()
      }
    }else if(behavior==='cards-counts-title'){
      await boot(page,row);const card=by(page,'group-card');await expect(card).toHaveCount(1)
      const metrics=await card.evaluate(node=>{const heading=node.querySelector('.rbac-card-heading'),title=node.querySelector('.application-group-card-title').getBoundingClientRect(),name=node.querySelector('.application-group-card-id').getBoundingClientRect(),count=node.querySelector('.rbac-card-count-label'),bold=count.querySelector('b').getBoundingClientRect(),range=document.createRange();range.selectNodeContents(count.lastChild);const label=range.getBoundingClientRect();return {direction:getComputedStyle(heading).flexDirection,titleBottom:title.bottom,nameTop:name.top,countGap:label.left-bold.right,gap:getComputedStyle(count).columnGap}})
      expect(metrics.direction).toBe('column');expect(metrics.nameTop).toBeGreaterThanOrEqual(metrics.titleBottom);expect(parseFloat(metrics.gap)).toBeGreaterThan(0);expect(metrics.countGap).toBeGreaterThan(0)
      await geometry(card,row.width);await expect(by(page,'group-count-scopes')).toContainText('1')
    }else if(behavior==='list-permission-summary'){
      await boot(page,row,{path:paths.permission});await expect(by(page,'permission-row')).toHaveText('read');const summary=root(page).locator('.rbac-permission-summary');await expect(summary).toContainText('Visible permission summary')
      const expand=summary.getByRole('button');await expect(expand).toBeVisible();await expand.click();await expect(summary).toContainText('Second permission line')
      expect(await root(page).locator('.table-wrap').last().evaluate(node=>node.scrollWidth>=node.clientWidth)).toBe(true)
      await boot(page,row,{path:paths.permission,namespaceGrant:'summary'})
      const expression=by(page,'permission-range-expression'),detail=root(page).locator('.rbac-permission-summary')
      await expect(detail).toHaveText('main · !company.* · FLOW / KVSTORE · READ / LIST · a, b')
      const explanation=(await text(page,'namespaceComplementTree')).replace('{namespace}','company')
      const tooltip=root(page).getByRole('tooltip')
      await page.mouse.move(5, 5)
      await expect(tooltip).toBeHidden()
      await expression.hover();await expect(tooltip).toHaveText(explanation);await geometry(tooltip,row.width)
      await by(page,'permission-row').hover();await expect(tooltip).toBeHidden()
      await expression.focus();await expect(tooltip).toHaveText(explanation)
      await page.keyboard.press('Tab');await expect(tooltip).toBeHidden()
      await expect(detail).not.toContainText(explanation)
      await by(page,'permission-edit').first().click()
      await expect(drawer(page,'permission').locator('[name=grant-namespace]')).toHaveCount(3)
      expect(await page.evaluate(()=>window.fixture.requests.filter(r=>r.method!=='GET').length)).toBe(0)
    }else if(behavior.startsWith('filter-popup')){
      await boot(page,row,{path:'users'});
      if(await root(page).locator('.mobile-toggle').count()){
        const trigger=root(page).locator('.mobile-toggle');await trigger.click();const sheet=root(page).locator('.mobile-sheet');await expect(sheet).toBeVisible()
        const bar=await root(page).locator('.mobile-bar').boundingBox()
        await expect.poll(async()=>{const box=await sheet.boundingBox();return Math.abs(box.y-bar.y-bar.height-8)}).toBeLessThanOrEqual(2)
        await geometry(sheet,row.width);await expect(sheet.locator('.sheet-apply')).toBeVisible()
        await expect(sheet.locator('.sheet-footer-actions button:visible')).toHaveCount(1)
        if(behavior==='filter-popup-buttons-reopen-scroll'){
          await sheet.locator('.field-row-header').first().click();await expect(sheet.locator('.field-row-body')).toBeVisible()
          await sheet.locator('.field-row-body .kel-select__wrapper').last().click()
          const options=root(page).locator('.kel-select-dropdown:visible');await expect(options).toBeVisible();await geometry(options,row.width)
          const scroll=options.locator('.kel-scrollbar__wrap');await expect.poll(()=>scroll.evaluate(node=>Math.abs(node.getBoundingClientRect().height-node.clientHeight))).toBeLessThanOrEqual(1)
          const scrollBox=await scroll.boundingBox();await page.mouse.move(scrollBox.x+20,scrollBox.y+30);await page.mouse.wheel(0,500);await expect.poll(()=>scroll.evaluate(node=>node.scrollTop)).toBeGreaterThan(0)
          await page.keyboard.press('Escape');await expect(options).toBeHidden();await expect(sheet).toBeVisible();await geometry(sheet,row.width)
          await sheet.locator('.sheet-apply').click();await expect(sheet).toBeHidden();await trigger.click();await expect(sheet).toBeVisible();await root(page).locator('.mobile-scrim').click({position:{x:2,y:2}});await expect(sheet).toBeHidden();await trigger.click();await expect(sheet).toBeVisible()
        }
      }else{
        const trigger=root(page).locator('.customize-button');await expect(trigger).toHaveCount(1);await trigger.click()
        const {id,popup}=await ownedFilterPopup(page,trigger)
        const observations=[]
        const observe=async step=>observations.push({step,...await filterPopupState(page,id)})
        try{
          await observe('initial-open-stable')
          const box=await geometry(popup,row.width),anchor=await trigger.boundingBox()
          expect(Math.abs(box.y-(anchor.y+anchor.height))).toBeLessThan(40)
          await expect(popup.locator('.advanced-add')).toBeVisible()
          if(behavior==='filter-popup-buttons-reopen-scroll'){
            await popup.locator('.advanced-add').click();const builder=root(page).locator('.adv-builder');await expect(builder).toBeVisible();await geometry(builder,row.width)
            await stableFilterPopup(page,id);await expect(popup).toBeHidden()
            await page.keyboard.press('Escape');await expect(builder).toBeHidden()
            await trigger.click();await ownedFilterPopup(page,trigger,id);await observe('reopened-stable-before-scroll')
            const beforeScroll=await page.evaluate(()=>scrollY)
            await page.mouse.wheel(0,500)
            await expect.poll(()=>page.evaluate(()=>scrollY),{message:'Real wheel must scroll the fixture document'}).toBeGreaterThan(beforeScroll)
            await stableFilterPopup(page,id);await observe('same-instance-after-scroll');await geometry(popup,row.width)
            await trigger.click();await stableFilterPopup(page,id);await observe('same-instance-after-trigger-close')
            // 0384: the old published SDK closes on mouseup then native click
            // reopens this same id. Keep this assertion red until a formal fix.
            await expect(popup).toBeHidden()
            await expect(trigger).not.toHaveAttribute('aria-describedby',id)
            await trigger.click();await ownedFilterPopup(page,trigger,id);await observe('reopened-after-confirmed-close')
          }
        }finally{
          await observe('final-exact-instance')
          await info.attach('filter-owned-instance-states',{body:JSON.stringify(observations,null,2),contentType:'application/json'})
        }
      }
    }else if(behavior.startsWith('state-')){
      const state=behavior.slice(6).replace('-retry','');await boot(page,row,{state})
      if(state==='normal')await expect(by(page,'group-card')).toBeVisible()
      else if(state==='empty'){await expect(by(page,'group-card')).toHaveCount(0);await expect(root(page)).toContainText(await text(page,'noRows'))}
      else if(state==='loading'){await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','true');await expect(root(page).getByRole('status')).toHaveText(await text(page,'loading'));await page.evaluate(()=>window.fixture.recover());await expect(by(page,'group-card')).toBeVisible()}
      else {const error=by(page,'request-error');await expect(error).toBeVisible();await expect(error.locator('p')).toHaveText(await text(page,state==='error'?'error':'denied'))
        await expect(by(page,'group-card')).toHaveCount(0)
        if(state==='error'){await page.evaluate(()=>window.fixture.recover());await error.getByRole('button').click();await expect(by(page,'group-card')).toBeVisible()}
        else {await expect(by(page,'sign-in-again')).toHaveText(await text(page,'signInAgain'));await expect(root(page).locator('.management-toolbar')).toHaveCount(0)}
      }
    }else if(behavior==='user-edit-save'){
      await boot(page,row,{path:'users'});await root(page).getByRole('button',{name:await text(page,'edit'),exact:true}).first().click();const d=drawer(page,'user');await expect(d).toBeVisible();await expect(d.locator('output')).toHaveText('alice');await d.locator('[name=name]').fill('Updated fixture');await d.locator('[data-test=drawer-save]').click();await expect(d).toBeHidden();await expect(root(page).locator('.kel-table__body-wrapper')).toContainText('Updated fixture')
    }else if(behavior==='inline-discard'){
      await boot(page,row,{path:'application-groups/team'});await by(page,'group-edit').click();const form=root(page).locator('.rbac-inline-form');await form.locator('textarea').fill('dirty inline');await form.getByRole('button',{name:await text(page,'cancel'),exact:true}).click()
      const confirm=by(page,'discard-confirm').filter({visible:true});await expect(confirm).toBeVisible();await confirm.getByRole('button',{name:await text(page,'cancel'),exact:true}).click();await expect(form.locator('textarea')).toHaveValue('dirty inline');await form.getByRole('button',{name:await text(page,'cancel'),exact:true}).click();await confirm.getByRole('button',{name:await text(page,'discard'),exact:true}).click();await expect(form).toBeHidden()
    }else if(behavior==='credential-copy-retry'){
      await boot(page,row,{path:paths.permission});await by(page,'credential-rotate').click();await by(page,'credential-rotate-confirm').click();const dialog=by(page,'credential-once');await expect(dialog).toBeVisible()
      await context.grantPermissions([]);await context.clearPermissions();await context.grantPermissions(['clipboard-read'],{origin:'http://127.0.0.1:4179'})
      // Browser permission denial is real; clipboard, events and components remain native.
      const session=await context.newCDPSession(page);const {targetInfo}=await session.send('Target.getTargetInfo');const browserContextId=targetInfo.browserContextId;await session.send('Browser.setPermission',{browserContextId,permission:{name:'clipboard-write'},setting:'denied',origin:'http://127.0.0.1:4179'})
      const copy=dialog.getByRole('button',{name:await text(page,'copyValue'),exact:true});await copy.click();await expect(dialog).toContainText(await text(page,'copyFailed'))
      await context.clearPermissions();await context.grantPermissions(['clipboard-read','clipboard-write']);await copy.click();await expect(dialog).toContainText(await text(page,'copied'));await dialog.getByRole('button',{name:await text(page,'close'),exact:true}).click();await expect(dialog).toBeHidden();await expect.poll(()=>root(page).evaluate(node=>Boolean(node.shadowRoot.activeElement?.isConnected))).toBe(true)
    }else if(behavior==='tabs-context-refresh-repeated-navigation'){
      await boot(page,row,{path:'application-groups/team/overview'})
      const transitions=[]
      for(let round=0;round<3;round++)for(const section of ['scopes','applications']){
        await page.evaluate(()=>window.fixture.holdRequest('/capabilities',true))
        const before=await page.evaluate(()=>({requests:window.fixture.requests.length,navigations:window.fixture.navigations.length}))
        await root(page).locator('#tab-'+section).click()
        await expect.poll(()=>page.evaluate(()=>window.fixture.requests.length)).toBeGreaterThan(before.requests)
        await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','true')
        await page.evaluate(theme=>window.fixture.theme(theme),row.theme)
        await page.evaluate(()=>window.fixture.releaseRequest('/capabilities'))
        const target='application-groups/team/'+section+'/'+(section==='scopes'?'read':'~Y2xpZW50')
        await expect.poll(()=>page.evaluate(()=>window.fixture.snapshot().context.fullPath)).toBe(target)
        await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','false')
        await expect(by(page,section==='scopes'?'scope-detail':'application-detail')).toBeVisible()
        await expect(root(page).locator('#tab-'+section)).toHaveAttribute('aria-selected','true')
        const navigations=await page.evaluate(before=>window.fixture.navigations.slice(before),before.navigations)
        expect(navigations).toEqual([{target,replace:true,status:'accepted'}])
        transitions.push({round,section,navigations})
      }
      expect(await page.evaluate(()=>window.fixture.requests.filter(row=>row.method!=='GET'))).toEqual([])
      for(const status of [403,503]){
        await page.evaluate(()=>window.fixture.holdRequest('/capabilities',true))
        const before=await page.evaluate(()=>({requests:window.fixture.requests.length,navigations:window.fixture.navigations.length}))
        const section=status===403?'scopes':'applications'
        await root(page).locator('#tab-'+section).click()
        await expect.poll(()=>page.evaluate(()=>window.fixture.requests.length)).toBeGreaterThan(before.requests)
        await page.evaluate(theme=>window.fixture.theme(theme),row.theme)
        await page.evaluate(status=>window.fixture.releaseRequest('/capabilities',status),status)
        const target='application-groups/team/'+section+'/'+(section==='scopes'?'read':'~Y2xpZW50')
        await expect.poll(()=>page.evaluate(()=>window.fixture.snapshot().context.fullPath)).toBe(target)
        await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','false')
        await expect(by(page,'request-error')).toHaveCount(0)
        expect(await page.evaluate(before=>window.fixture.navigations.slice(before),before.navigations)).toEqual([{target,replace:true,status:'accepted'}])
        transitions.push({oldTransportStatus:status,section,target})
      }
      const before=await page.evaluate(()=>({requests:window.fixture.requests.filter(row=>row.route==='/capabilities').length,navigations:window.fixture.navigations.length,path:window.fixture.snapshot().context.fullPath}))
      await page.evaluate(()=>window.fixture.refreshCapabilitiesContext(true))
      await root(page).locator('#tab-scopes').click()
      await expect(by(page,'request-error')).toBeVisible()
      await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','false')
      const after=await page.evaluate(()=>({requests:window.fixture.requests.filter(row=>row.route==='/capabilities').length,navigations:window.fixture.navigations.length,path:window.fixture.snapshot().context.fullPath}))
      expect(after).toEqual({...before,requests:before.requests+3})
      await expect(root(page).locator('#tab-applications')).toHaveAttribute('aria-selected','true')
      await page.evaluate(()=>window.fixture.refreshCapabilitiesContext(false))
      await page.evaluate(()=>window.fixture.holdRequest('/capabilities',true))
      const requests=await page.evaluate(()=>window.fixture.requests.length)
      await root(page).locator('#tab-scopes').click()
      await expect.poll(()=>page.evaluate(()=>window.fixture.requests.length)).toBeGreaterThan(requests)
      await page.evaluate(theme=>{window.fixture.capabilityStatus(403);window.fixture.theme(theme)},row.theme)
      await page.evaluate(()=>window.fixture.releaseRequest('/capabilities',200))
      await expect(by(page,'sign-in-again')).toBeVisible()
      await expect(by(page,'application-detail')).toHaveCount(0)
      await expect(by(page,'scope-detail')).toHaveCount(0)
      expect(await page.evaluate(()=>window.fixture.navigations.length)).toBe(before.navigations)
      expect(await page.evaluate(()=>window.fixture.requests.filter(row=>row.method!=='GET'))).toEqual([])
      await info.attach('tabs-context-refresh-transitions',{body:JSON.stringify(transitions,null,2),contentType:'application/json'})
    }else if(behavior.startsWith('default-')){
      const section=behavior==='default-scope-continuity-query'?'scopes':'applications'
      const prefix='application-groups/team/'+section+'/'
      const selector=section==='scopes'?'scope-detail':'application-detail'
      const query=behavior.endsWith('continuity-query')?(section==='applications'?'?permissionKey=read&size=10':'?size=10&probe=scope-query'):''
      await boot(page,row,{path:'application-groups/team/'+section+query,holdCanonical:prefix})
      await canonicalPending(page,prefix);await expect(by(page,selector)).toBeVisible()
      if(behavior.endsWith('continuity-query')){
        await observeDetail(page,`[data-test="${selector}"]`)
        await page.evaluate(()=>window.fixture.holdRequest('/capabilities'))
        const capabilities=await page.evaluate(()=>window.fixture.requests.filter(item=>item.route==='/capabilities').length)
        await page.evaluate(()=>window.fixture.releaseNavigation())
        await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','true')
        await expect(by(page,selector)).toBeVisible()
        await expect.poll(()=>page.evaluate(()=>window.fixture.requests.filter(item=>item.route==='/capabilities').length)).toBe(capabilities+1)
        await page.evaluate(()=>window.fixture.releaseRequest('/capabilities'))
        await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','false')
        await assertContinuity(page,info)
        const destination=await page.evaluate(()=>window.fixture.snapshot().context.fullPath)
        const location=new URL(destination,'https://fixture.invalid/')
        expect(location.pathname).toBe('/'+prefix+(section==='scopes'?'read':'~Y2xpZW50'))
        expect(location.searchParams.get('size')).toBe('10')
        if(section==='applications'){expect(location.searchParams.get('permissionKey')).toBe(null);expect(location.searchParams.get('filters[key][EQUALS]')).toBe('read');await expect(by(page,'permission-row')).toHaveText('read')}
        else expect(location.searchParams.get('probe')).toBe('scope-query')
        await info.attach('canonical-query',{body:JSON.stringify({destination,requests:await page.evaluate(()=>window.fixture.requests)},null,2),contentType:'application/json'})
        await info.attach('canonical-rendered-page',{body:await page.screenshot({fullPage:true}),contentType:'image/png'})
      }else if(behavior==='default-selection-rejection-clears'){
        await page.evaluate(prefix=>window.fixture.rejectNavigation(prefix,403),prefix)
        await page.evaluate(()=>window.fixture.releaseNavigation())
        await expect(by(page,'request-error').locator('p')).toHaveText(await text(page,'denied'))
        await expect(by(page,'sign-in-again')).toBeVisible();await expect(by(page,'application-detail')).toHaveCount(0);await expect(by(page,'permission-row')).toHaveCount(0)
        expect(await page.evaluate(()=>window.fixture.snapshot().context.path)).toBe('application-groups/team/applications')
      }else if(behavior==='default-selection-identity-change'){
        await page.evaluate(()=>{window.fixture.capabilities({subject:'bob'});window.fixture.holdRequest('/application-groups/team')})
        await page.evaluate(()=>window.fixture.releaseNavigation())
        await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','true')
        await expect(by(page,'application-detail')).toHaveCount(0);await expect(by(page,'permission-row')).toHaveCount(0)
        await page.evaluate(()=>window.fixture.releaseRequest('/application-groups/team'))
        await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','false');await expect(by(page,'application-detail')).toBeVisible()
      }else{
        const before=await page.evaluate(()=>window.fixture.requests.filter(item=>item.route.endsWith('/permissions')).length)
        await page.evaluate(()=>window.fixture.holdRequest('/application-groups/team/applications/~Y2xpZW50/permissions',true))
        await page.evaluate(()=>window.fixture.releaseNavigation())
        await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','true')
        await expect.poll(()=>page.evaluate(()=>window.fixture.requests.filter(item=>item.route.endsWith('/permissions')).length)).toBe(before+1)
        await page.evaluate(()=>window.fixture.navigate('application-groups/team'))
        await expect(by(page,'group-detail')).toBeVisible();await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','false')
        await root(page).getByRole('tab').filter({hasText:await text(page,'scopes')}).click()
        await expect(by(page,'scope-detail')).toBeVisible();await expect(by(page,'access-control-root')).toHaveAttribute('aria-busy','false')
        await page.evaluate(()=>window.fixture.releaseRequest('/application-groups/team/applications/~Y2xpZW50/permissions'))
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
        expect(await page.evaluate(()=>window.fixture.snapshot().context.path)).toBe('application-groups/team/scopes/read')
        await expect(by(page,'scope-detail')).toBeVisible();await expect(by(page,'application-detail')).toHaveCount(0)
        await info.attach('rapid-navigation',{body:JSON.stringify(await page.evaluate(()=>({context:window.fixture.snapshot().context,navigations:window.fixture.navigations,requests:window.fixture.requests})),null,2),contentType:'application/json'})
      }
    }else if(behavior==='theme-switch-refresh-system'){
      await boot(page,row);const colors={}
      for(const theme of ['light','dark','dark-2']){await page.evaluate(theme=>window.fixture.theme(theme),theme);colors[theme]=await root(page).locator('.rbac-page').evaluate(node=>{const css=getComputedStyle(node);return {background:css.backgroundColor,color:css.color}})}
      expect(new Set(Object.values(colors).map(value=>value.background)).size).toBe(3)
      await page.evaluate(()=>window.fixture.theme('system'));await page.emulateMedia({colorScheme:'dark'});await expect.poll(()=>page.evaluate(()=>window.fixture.snapshot().effective)).toBe('dark')
      await expect.poll(()=>root(page).locator('.rbac-page').evaluate(node=>getComputedStyle(node).backgroundColor)).toBe(colors.dark.background)
      await page.reload();await page.waitForFunction(()=>window.fixture?.ready);await expect(by(page,'group-card')).toBeVisible()
      const snapshot=await page.evaluate(()=>window.fixture.snapshot());expect(snapshot.theme).toBe(row.theme)
      expect(await root(page).locator('.rbac-page').evaluate(node=>getComputedStyle(node).backgroundColor)).toBe(colors[snapshot.effective].background)
      await info.attach('theme-colors',{body:JSON.stringify(colors),contentType:'application/json'})
    }
    await expect(root(page)).not.toContainText(/\{\w+\}|undefined|\[object Object\]/)
    if(row.behavior.startsWith('state-') || row.behavior.endsWith('native-style'))await info.attach('rendered-page',{body:await page.screenshot({fullPage:true}),contentType:'image/png'})
  }finally{expect(unexpected,'Unknown console/page/request errors').toEqual([])}
})
