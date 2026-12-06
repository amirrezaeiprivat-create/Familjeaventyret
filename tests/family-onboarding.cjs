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
    for(const [width,mode,expected] of [[390,'create','Team <Sol> & Måne'],[1280,'join','Redan sparat ÅÄÖ'],[390,'existing','Vårt gamla familjenamn']]){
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
            const member=()=>({family_id:'test-family',user_id:user.id,display_name:'Testnamn',role:'admin',xp:0,tokens:0,streak:0,is_active:true});
            const dataFor=table=>table==='family_members'?(familyName?[member()]:[]):table==='families'?{name:familyName}:[];
            return {
              auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user}}}),onAuthStateChange(){}},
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
      if(mode!=='existing'){
        const family=page.getByRole('textbox',{name:'Familjenamn',exact:true});
        const nickname=page.getByRole('textbox',{name:'Ditt visningsnamn',exact:true});
        await family.waitFor();
        assert.equal(await family.inputValue(),'');
        assert.equal(await nickname.inputValue(),'Testnamn');
        assert.deepEqual(await page.locator('[data-family-name]').allTextContents(),['Familjen','Familjen']);
        if(mode==='create'){
          const create=page.getByRole('button',{name:'Skapa ny familj',exact:true});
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
          const join=page.getByRole('button',{name:'Gå med med kod',exact:true});
          await join.click();
          await page.getByText('Skriv din inbjudningskod.',{exact:true}).waitFor();
          await page.getByRole('textbox',{name:'Inbjudningskod',exact:true}).fill(' banan-klöver ');
          await join.click();
          assert.deepEqual(await page.evaluate(()=>window.onboardingCalls.find(c=>c.name==='join_family')?.args),{p_invite_code:'banan-klöver',p_display_name:'Testnamn'});
          assert.equal(await page.evaluate(()=>window.onboardingCalls.some(c=>c.name==='create_family')),false);
        }
      }
      await page.locator('body.supabase-active').waitFor();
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
