"""LAB shell and real handlers, synthetic authenticated reads, no external traffic."""
import functools, http.server, os, pathlib, shutil, threading
from playwright.sync_api import sync_playwright, expect

ROOT = pathlib.Path(__file__).resolve().parents[2]
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f'http://127.0.0.1:{server.server_port}'

try:
    with sync_playwright() as p:
        executable = os.environ.get('SGP_QA_CHROME') or shutil.which('google-chrome') or shutil.which('chromium')
        browser = p.chromium.launch(executable_path=executable, args=['--no-sandbox'])
        for width in [1440, 390]:
            page = browser.new_page(viewport={'width': width, 'height': 900})
            page.set_default_timeout(5000)
            page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin) else r.abort())
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.add_init_script("""(() => {
                sessionStorage.setItem('sgp_one_session','QA');
                window.queries=[];
                window.failWeek=null;window.slowWeek=null;
                const makeQuery=()=>{const q={then:f=>Promise.resolve({data:[],error:null}).then(f)};
                  for(const key of ['select','limit','order','range','in','eq','gte','lte'])q[key]=()=>q;
                  return q;
                };
                window.supabase={createClient:()=>({from:makeQuery,rpc:async(name,args={})=>{
                    const week=name==='sgp_alertas_accesorio_consultar'?args.p_parametros?.p_semana:args.p_semana;
                    queries.push({name,week,source:args.p_fuente});
                    if(name==='sgp_sesion_actual')return {data:{valida:true,nombre:'QA',usuario:'qa',rol:'ADMINISTRADOR'}};
                    if(week===window.slowWeek&&name==='sgp_mecanizado_cobertura_ordenes')await new Promise(r=>setTimeout(r,450));
                    if(week===window.failWeek&&name==='sgp_mecanizado_cobertura_ordenes')return {error:{code:'57014',message:'canceling statement due to statement timeout'}};
                    if(name==='sgp_alertas_accesorio_consultar'&&week)return {data:[{
                        reserva:'QA-'+week,semana:week,sistema:'ES-EL400',acabado:'QA',grupo:1,cantidad:4,vidrio_cant:4,vidrio_pct:100,
                        ordenes:[{produccion:'Orden '+week,cantidad:4}],partes:[]
                    }]};
                    return {data:[],error:null};
                }})};
            })()""")
            page.goto(origin)
            try: expect(page.locator('#authStatus')).to_contain_text('ADMINISTRADOR')
            except AssertionError: raise AssertionError((errors,page.evaluate('window.queries'),page.locator('#authStatus').inner_text()))
            if width < 761: page.locator('#mobileMenuToggle').click()
            page.locator('.nav [data-view=mecanizado]').click()
            page.locator('[data-mach-tab=programacion]').click()
            page.locator('#sgpProgTabs [data-tab=reservas]').click()
            status = page.locator('#progLoadStatus')
            field = page.locator('#progWeek')
            data = page.locator('#progPool')
            expect(status).to_contain_text('consultada')
            assert field.get_attribute('type') == 'number'
            page.evaluate('window.queries=[]')
            field.fill('50')
            field.press('Tab')
            page.wait_for_timeout(120)
            assert page.evaluate('!queries.some(x=>x.week===50)')
            page.locator('#progRefresh').click()
            expect(status).to_have_text('Semana 50 consultada.')
            expect(data).to_contain_text('QA-50')
            assert page.evaluate("""()=>['sgp_alertas_accesorio_consultar','sgp_mecanizado_cobertura_programacion','sgp_mecanizado_cobertura_ordenes'].every(name=>queries.some(x=>x.name===name&&x.week===50))""")
            for invalid in ['','0','54','5.5']:
                page.evaluate('window.queries=[]')
                field.fill(invalid)
                field.press('Enter')
                expect(status).to_contain_text('del 1 al 53')
                expect(data).to_contain_text('QA-50')
                assert page.evaluate('queries.length') == 0
            page.evaluate('window.failWeek=51')
            field.fill('51')
            field.press('Enter')
            expect(status).to_contain_text('semana 51 tardó demasiado')
            assert data.is_hidden()
            page.evaluate('window.failWeek=null')
            page.locator('#progRefresh').click()
            expect(data).to_contain_text('QA-51')
            expect(status).to_have_text('Semana 51 consultada.')
            page.evaluate('window.slowWeek=49')
            field.fill('49')
            field.press('Enter')
            expect(status).to_contain_text('Consultando semana 49')
            field.fill('50')
            field.press('Enter')
            expect(status).to_have_text('Semana 50 consultada.')
            page.wait_for_timeout(500)
            expect(data).to_contain_text('QA-50')
            expect(data).not_to_contain_text('QA-49')
            assert page.locator('#progRefresh').is_visible()
            assert not errors, errors
            print(f'{width}px: semana explícita, validación, timeout, reintento y respuestas fuera de orden OK')
            page.close()
finally:
    server.shutdown()
