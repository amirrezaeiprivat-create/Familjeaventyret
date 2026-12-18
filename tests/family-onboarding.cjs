// Local browser test; intercepts Supabase with synthetic users and family names.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const path=require('node:path');
const origin='http://127.0.0.1:8797';

(async()=>{
  const server=spawn('python3',['-m','http.server','8797','--bind','127.0.0.1'],{cwd:path.join(__dirname,'..'),stdio:'ignore'});
  let browser;
  try {
    let up=false;
    for(let i=0;i<60&&!up;i++){
      up=await fetch(origin).then(r=>r.ok,()=>false);
      if(!up)await new Promise(r=>setTimeout(r,50));
    }
    assert.ok(up);
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
    for(const [width,mode,expected] of [[390,'login',''],[390,'create','Team <Sol> & Måne'],[390,'join','Redan sparat ÅÄÖ'],[1280,'join','Redan sparat ÅÄÖ'],[390,'existing','Vårt gamla familjenamn']]){
      const page=await browser.newPage({viewport:{width,height:844},hasTouch:width===390});
      const errors=[];
      page.on('pageerror',err=>errors.push(String(err)));
      await page.route('**/*',route=>{
        const url=route.request().url();
        if(url.startsWith(origin+'/'))return route.continue();
        if(!url.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js'))return route.abort();
        return route.fulfill({contentType:'text/javascript',body:`
          window.onboardingCalls=[];
          window.supabase={createClient(){
            const user={id:'test-user',user_metadata:{display_name:'Testnamn'}};
            let familyName=${mode==='existing'?JSON.stringify(expected):'null'};
            const member=()=>({family_id:'test-family',user_id:user.id,display_name:'Testnamn',role:${JSON.stringify(mode==='join'?'player':'admin')},xp:0,tokens:0,streak:0,is_active:true});
            const dataFor=table=>table==='family_members'?(familyName?[member()]:[]):table==='families'?{name:familyName}:[];
            return {
              auth:{getUser:async()=>({data:{user:${mode==='login'?'null':'user'}}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
              from(table){const q={then:resolve=>Promise.resolve({data:dataFor(table),error:null}).then(resolve)};
                for(const k of ['select','eq','in','order','limit','gt','is','single','maybeSingle','gte','lte'])q[k]=()=>q;
                return q;},
              async rpc(name,args){
                window.onboardingCalls.push({name,args});
                if(name==='create_family')familyName=args.p_name;
                if(name==='join_family')familyName=${JSON.stringify(expected)};
                return {data:[],error:null};
              },
              channel(){return {on(){return this},subscribe(){return this}}},removeChannel(){}
            };
          }};`
        });
      });
      await page.goto(origin);
      const shot=async label=>{
        if(process.env.AUDIT_ONBOARDING_SHOTS && width===390)
          await page.screenshot({path:path.join(process.env.AUDIT_ONBOARDING_SHOTS,label+'.png'),animations:'disabled'});
      };
      if(mode==='login'){
        const auth=page.locator('#auth-form');
        await auth.waitFor();
        assert.equal(await auth.locator('[name="displayName"]').count(),0);
        assert.equal(await auth.locator('[name="password"]').getAttribute('autocomplete'),'current-password');
        const toggle=auth.getByRole('button',{name:'Visa lösenord'});
        await toggle.click();
        assert.equal(await auth.locator('[name="password"]').getAttribute('type'),'text');
        await toggle.click();
        assert.equal(await auth.locator('[name="password"]').getAttribute('type'),'password');
        const contrast=await auth.getByRole('button',{name:'Logga in',exact:true}).evaluate(button=>{
          const root=document.documentElement;
          const before=root.getAttribute('data-season');
          const luminance=rgb=>rgb.match(/[\d.]+/g).slice(0,3).map(Number)
            .map(value=>value/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4)
            .reduce((acc,value,index)=>acc+value*[.2126,.7152,.0722][index],0);
          const ratios={};
          for(const season of ['winter','spring','summer','autumn','christmas']){
            root.dataset.season=season;
            const style=getComputedStyle(button);
            const [low,high]=[luminance(style.backgroundColor),luminance(style.color)].sort((a,b)=>a-b);
            ratios[season]=style.backgroundImage==='none'?(high+.05)/(low+.05):0;
          }
          if(before)root.dataset.season=before;else delete root.dataset.season;
          return ratios;
        });
        for(const [season,ratio] of Object.entries(contrast))assert.ok(ratio>=4.5,`Inloggning ${season}: ${ratio}`);

        await shot('01-Logga-in');
        await page.getByRole('button',{name:'Nytt här? Skapa ett konto'}).click();
        assert.equal(await auth.locator('[name="displayName"]').count(),1);
        assert.equal(await auth.locator('[name="password"]').getAttribute('autocomplete'),'new-password');
        assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Skapa ditt konto');
        assert.deepEqual(errors,[]);
        await page.close();
        continue;
      }
      if(mode!=='existing'){
        const gate=page.locator('#family-form');
        await gate.waitFor();
        assert.equal(await gate.locator('input').count(),0);
        const choice=gate.getByRole('button',{name:mode==='create'?/Skapa familj/:/Använd inbjudningskod/});
        assert.ok((await choice.boundingBox()).height>=44);
        if(mode==='create')await shot('02-Valj-familjeväg');
        await choice.click();
        assert.equal(await page.evaluate(()=>document.activeElement?.tagName),'H1');
        const family=page.getByRole('textbox',{name:'Familjenamn',exact:true});
        const nickname=page.getByRole('textbox',{name:'Ditt visningsnamn',exact:true});
        await nickname.waitFor();
        assert.equal(await nickname.inputValue(),'Testnamn');
        assert.equal(await family.count(),mode==='create'?1:0);
        assert.equal(await gate.locator('[name="invite"]').count(),mode==='join'?1:0);
        await shot(mode==='create'?'03-Skapa-familj':'04-Ga-med');
        await nickname.fill('Testnamn justerat');
        await gate.getByRole('button',{name:'Tillbaka till valen'}).click();
        assert.equal(await gate.locator('input').count(),0);
        await choice.click();
        assert.equal(await nickname.inputValue(),'Testnamn justerat');
        await nickname.fill('Testnamn');
        assert.deepEqual(await page.locator('[data-family-name]').allTextContents(),['Familjen','Familjen']);
        if(mode==='create'){
          const create=page.getByRole('button',{name:'Skapa familj',exact:true});
          await create.click();
          assert.equal(await family.evaluate(el=>el.validity.valueMissing),true);
          await family.fill('   ');
          await create.click();
          await page.getByText('Välj ett familjenamn på 2–80 tecken.',{exact:true}).waitFor();
          assert.equal(await page.evaluate(()=>window.onboardingCalls.filter(c=>c.name==='create_family').length),0);
          await family.fill('  '+expected+'  ');
          await create.click();
          assert.deepEqual(await page.evaluate(()=>window.onboardingCalls.find(c=>c.name==='create_family')?.args),{p_name:expected,p_display_name:'Testnamn'});
        }else{
          const join=page.getByRole('button',{name:'Gå med i familjen',exact:true});
          await join.click();
          await page.getByText('Skriv din inbjudningskod.',{exact:true}).waitFor();
          await page.getByRole('textbox',{name:'Inbjudningskod',exact:true}).fill(' banan-klöver ');
          await join.click();
          assert.deepEqual(await page.evaluate(()=>window.onboardingCalls.find(c=>c.name==='join_family')?.args),{p_invite_code:'banan-klöver',p_display_name:'Testnamn'});
          assert.equal(await page.evaluate(()=>window.onboardingCalls.some(c=>c.name==='create_family')),false);
        }
      }
      await page.locator('body.supabase-active').waitFor();
      if(mode==='create'){
        const first=page.getByRole('heading',{name:'Lägg till en syssla',exact:true});
        await first.waitFor();
        assert.equal(await first.evaluate(el=>el===document.activeElement),true);
      }else if(mode==='join'){
        await page.getByRole('heading',{name:'Dagens äventyr',exact:true}).waitFor();
        assert.equal(await page.locator('#admin-create-quest').count(),0);
      }
      await page.waitForFunction(value=>[...document.querySelectorAll('[data-family-name]')].every(el=>el.textContent===value),expected);
      assert.deepEqual(await page.locator('[data-family-name]').allTextContents(),[expected,expected]);
      const profile=width===390?page.locator('.top-avatar'):page.locator('.sidebar-player');
      await profile.click();
      await page.waitForFunction(value=>document.querySelector('.profile-card > p')?.textContent.endsWith(value),expected);
      assert.ok(await page.locator('.profile-card > p').evaluate(el=>!el.children.length),'The name is text, not markup');
      if(mode==='existing')assert.equal(await page.evaluate(()=>window.onboardingCalls.some(c=>c.name==='create_family'||c.name==='join_family')),false);
      assert.deepEqual(errors,[]);
      await page.close();
    }
    console.log('Passed: own family name, required name, join without family name, and unchanged existing names.');
  }finally{await browser?.close();server.kill();}
})().catch(err=>{console.error(err);process.exitCode=1;});
