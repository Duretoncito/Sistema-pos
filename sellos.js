// Tarjetas de Crisanta. Las decisiones de saldo, inventario y canje las valida Supabase.
function crearTarjetaPOS({db, $, esc, f, fd, pintarCarrito, rol}) {
  const panel=$("panelTarjeta"), libre=$("clienteLibre"), ficha=$("fichaCliente");
  let activa=false, seleccion=null, premio=null, intento=null, sesion=0, vista=0, vistaAdmin=0;
  const enlace=c=>"https://duretoncito.github.io/Crisanta-licores-y-vapers/?t="+encodeURIComponent(c.token);
  const mascara=c=>c.slice(0,3)+" *** "+c.slice(-4);
  async function rpc(nombre,args) {
    const {data,error}=await db.rpc(nombre,args);
    if(error) throw new Error(error.message);
    return data;
  }
  function accion(nodo,fn,aviso=$("errorTarjeta")) {
    nodo.onclick=async()=>{
      nodo.disabled=true;
      const actual=sesion;
      aviso.textContent="";
      try {await fn();} catch(e) {if(actual===sesion) aviso.textContent=e.message;}
      finally {nodo.disabled=false;}
    };
  }
  function buscar(input,lista,seleccionar,aviso,conRecientes=false) {
    let timer,revision=0;
    const actualizar=()=>{
      const clave=++revision, actual=sesion, q=input.value.trim();
      const recientes=conRecientes && !q;
      const vigente=()=>clave===revision && actual===sesion && input.isConnected && input.oninput===actualizar;
      clearTimeout(timer);lista.replaceChildren();
      if (conRecientes) {
        vistaAdmin++;
        ficha.replaceChildren();
        aviso.textContent="";
      }
      if(!recientes && q.length<2) {
        if(conRecientes && q) lista.textContent="Escribe al menos dos caracteres para buscar.";
        return;
      }
      timer=setTimeout(async()=>{
        if(!vigente()) return;
        try {
          const filas=recientes ? await rpc("clientes_recientes",{}) : await rpc("buscar_clientes",{p_q:q});
          if(!vigente()) return;
          if(!filas.length) lista.textContent=recientes ? "Todavía no hay clientes registrados." : "Sin coincidencias.";
          else if(recientes) {
            const titulo=document.createElement("h3");
            titulo.textContent="Últimos clientes registrados";
            lista.append(titulo);
          }
          filas.forEach(c=>{
            const b=document.createElement("button");
            b.type="button";b.textContent=c.nombre+" · "+mascara(c.celular)+" · "+c.sellos+" sellos";
            accion(b,()=>seleccionar(c),aviso); lista.append(b);
          });
        } catch(e) {if(vigente()) aviso.textContent=e.message;}
      },recientes ? 0 : 220);
    };
    input.oninput=actualizar;
  }
  function limpiar() {
    vista++; seleccion=null;premio=null;intento=null;
    libre.hidden=false;panel.hidden=!activa;
    panel.innerHTML='<button id="buscarRegistrado" type="button">Buscar cliente registrado</button>';
    $("buscarRegistrado").onclick=busquedaCaja;
    $("errorTarjeta").textContent="";
  }
  function busquedaCaja() {
    vista++;libre.hidden=true;
    panel.innerHTML='<label>Celular o nombre <input id="buscaCaja" autocomplete="off"></label><div id="clientesCaja"></div><button id="nuevoCliente">Registrar nuevo</button><button id="volverCaja">Cancelar</button>';
    buscar($("buscaCaja"),$("clientesCaja"),c=>seleccionar(c.id),$("errorTarjeta"));
    $("nuevoCliente").onclick=registro;$("volverCaja").onclick=limpiar;$("buscaCaja").focus();
  }
  function registro() {
    vista++;
    panel.innerHTML='<label>Nombre <input id="nombreNuevo" maxlength="120"></label><label>Celular <input id="celNuevo" inputmode="tel" maxlength="10"></label><label><input type="checkbox" id="autoriza"> El cliente autoriza el tratamiento de sus datos</label><button id="guardarNuevo">Guardar y seleccionar</button><button id="volverCaja">Volver</button>';
    $("volverCaja").onclick=busquedaCaja;
    accion($("guardarNuevo"),async()=>{
      const nombre=$("nombreNuevo").value.trim(),celular=$("celNuevo").value.trim(), autorizacion=$("autoriza").checked;
      if(!nombre || !/^3\d{9}$/.test(celular) || !autorizacion) throw new Error("Confirma nombre, celular y autorización.");
      if(!confirm("¿El cliente confirma este celular? "+celular)) return;
      const revision=vista;
      const c=await rpc("registrar_cliente",{p_nombre:nombre,p_celular:celular,p_autoriza:autorizacion});
      if(revision===vista) await seleccionar(c.id);
    });
  }
  async function seleccionar(id) {
    ocultarWhatsApp();
    const revision=++vista;
    const c=await rpc("estado_cliente",{p_cliente:id});
    if(revision!==vista) return;
    if(!c) throw new Error("La ficha ya no está activa.");
    seleccion=c;premio=null;intento=null;libre.hidden=true;$("cli").value="";
    panel.innerHTML='<div class="seleccionCliente"><b>'+esc(c.nombre)+'</b> · '+esc(mascara(c.celular))+
      '<p>'+c.sellos+' de '+c.total_sellos+' sellos · '+f(c.avance)+' hacia el siguiente</p>'+
      '<label><input type="checkbox" id="silencioCaja"> No enviarle mensajes</label><button id="quitarCliente">Quitar cliente</button></div><div id="canjeCaja"></div>';
    pintarCarrito();
    $("quitarCliente").onclick=()=>{limpiar();pintarCarrito();};
    const chk=$("silencioCaja");chk.checked=c.no_mensajes;
    accion(chk,async()=>{try {await rpc("set_no_mensajes",{p_cliente:id,p_valor:chk.checked}); c.no_mensajes=chk.checked;} catch(e){chk.checked=c.no_mensajes;throw e;}});
    if(!c.premio_id) return;
    const productos=await rpc("productos_premio",{});
    if(revision!==vista) return;
    const bloque=$("canjeCaja");
    if(!productos.length){bloque.textContent="Premio disponible. Por ahora no hay referencias habilitadas con stock.";return;}
    bloque.innerHTML='<h3>Premio disponible</h3><label>Producto <select id="productoCanje">'+
      productos.map(p=>'<option value="'+p.id+'">'+esc(p.nombre)+' × '+p.cantidad+'</option>').join("")+
      '</select></label><label>Código del cliente <input id="codigoCanje" autocomplete="off" maxlength="10" placeholder="CRS-XXXXXX"></label><button id="agregarCanje">Agregar premio</button>';
    accion($("agregarCanje"),async()=>{
      const codigo=$("codigoCanje").value.trim().toUpperCase(),p=productos.find(x=>x.id===Number($("productoCanje").value));
      await rpc("validar_premio",{p_cliente:id,p_codigo:codigo});
      if(revision!==vista) return;
      premio={...p,codigo};bloque.innerHTML='<button id="quitarPremio">Quitar premio</button>';
      $("quitarPremio").onclick=()=>seleccionar(id).catch(e=>{$("errorTarjeta").textContent=e.message;});
      pintarCarrito();
    });
  }
  async function cobrar(base,metodo,efectivo) {
    const args={p_cliente_id:seleccion.id,p_vendedor:base.p_vendedor,p_metodo:metodo,p_domicilio:base.p_domicilio,
      p_domi_tienda:base.p_domi_tienda,p_items:base.p_items,p_efectivo:efectivo,p_codigo:premio?.codigo||null,p_producto:premio?.id||null};
    const firma=JSON.stringify(args);
    if(!intento || intento.firma!==firma) intento={firma,clave:crypto.randomUUID()};
    return db.rpc("venta_con_tarjeta",{...args,p_solicitud:intento.clave});
  }
  let avisoTemporal=null;
  function ocultarWhatsApp() {
    if(!avisoTemporal) return;
    clearTimeout(avisoTemporal.timer);
    avisoTemporal.nodo.remove();
    avisoTemporal=null;
  }
  function botonWhatsApp(destino,c,mensaje,hito,rotulo) {
    const b=document.createElement("button");
    b.type="button"; b.textContent=rotulo || (hito?"Enviar por WhatsApp":"Enviar resumen (opcional)");
    if(hito) b.className="botonHito";
    destino.append(b);
    b.onclick=async()=>{
      if(!b.isConnected || b.disabled) return;
      if(avisoTemporal?.nodo===destino) {
        const vencido=Date.now()>=avisoTemporal.fin;
        ocultarWhatsApp();
        if(vencido) return;
      }
      window.open("https://wa.me/57"+c.celular+"?text="+encodeURIComponent(mensaje+" "+enlace(c)),"_blank","noopener,noreferrer");
      b.disabled=true;
      try{await rpc("registrar_mensaje",{p_cliente:c.id});b.textContent="WhatsApp abierto";}
      catch {b.textContent="WhatsApp abierto · envío sin registrar";}
    };
  }
  function despuesDeVenta(r) {
    ocultarWhatsApp();
    limpiar();
    const resumen=$("resumenTarjeta");resumen.replaceChildren();
    if(!r) return;
    const c=r.cliente, nombre=c.nombre.trim().split(/\s+/)[0], primer=c.mensajes===0;
    const progreso="Llevas "+c.sellos+" de "+c.total_sellos+".";
    const detalle=document.createElement("p");
    detalle.textContent=c.nombre+" · +"+r.sellos_sumados+" sellos"+(r.completo?" · Tarjeta completa":"")+(r.producto?" · Premio entregado: "+r.producto:"");
    resumen.append(detalle);
    if(c.no_mensajes && !r.producto && !r.completo) return;
    const valor=Number(c.valor_sello)||0, pesos=n=>"$"+Math.round(n).toLocaleString("es-CO"), meta=c.total_sellos;
    let msg;
    if(r.producto) msg="Hola "+nombre+". Ya te entregamos tu premio: "+r.producto+"."+(r.completo?" Tienes otro premio disponible.":"")+
      " Tu tarjeta sigue sumando, llevas "+c.sellos+" de "+meta+":";
    else if(r.completo) msg="Hola "+nombre+". ¡Completaste tus "+meta+" sellos! Ya puedes reclamar un producto gratis (no incluye domicilio).\n"+
      "Mira los premios y muestra tu código en caja:";
    else if(primer) msg="Hola "+nombre+" 👋 Ya tienes tu tarjeta de sellos de Crisanta. Llevas "+c.sellos+" de "+meta+".\n"+
      (valor?"Por cada "+pesos(valor)+" en compras ganas 1 sello, y al juntar "+meta+" eliges un producto gratis (no incluye domicilio).\n":"")+
      "Mira tu tarjeta y los premios aquí:";
    else msg="Hola "+nombre+" 👋 "+(r.sellos_sumados?"Tu compra sumó "+r.sellos_sumados+(r.sellos_sumados===1?" sello.":" sellos."):"Tu compra sumó a tu próximo sello.")+" "+progreso+"\n"+
      (valor && c.sellos<meta?"Te faltan "+pesos(valor-Number(c.avance))+" para el próximo.\n":"")+
      "Tu tarjeta y los premios:";
    const nodo=document.createElement("div"), duracion=15000;
    nodo.className="whatsappTemporal";
    resumen.append(nodo);
    avisoTemporal={nodo,fin:Date.now()+duracion,timer:setTimeout(()=>{
      if(avisoTemporal?.nodo===nodo) ocultarWhatsApp();
    },duracion)};
    nodo.style.setProperty("--duracion",duracion+"ms");
    botonWhatsApp(nodo,c,msg,primer||r.producto||r.completo);
  }

  function abrirClientes() {
    if (!["admin", "caja"].includes(rol())) return;
    vistaAdmin++;
    ficha.replaceChildren();
    $("adminAviso").textContent = "";
    $("adminBuscar").value="";
    buscar($("adminBuscar"),$("adminResultados"),c=>verFicha(c.id),$("adminAviso"),true);
    $("adminBuscar").oninput();
  }
  async function verFicha(id) {
    const perfil = rol();
    if (!["admin", "caja"].includes(perfil)) return;
    const revision = ++vistaAdmin;
    ficha.replaceChildren();
    const c = await rpc(perfil === "admin" ? "ficha_cliente" : "estado_cliente", {p_cliente:id});
    if (revision !== vistaAdmin || rol() !== perfil) return;
    if(!c) throw new Error("Ficha inactiva");
    if (perfil === "caja") {
      ficha.innerHTML = '<div class="box"><h3>' + esc(c.nombre) + '</h3><p>' + esc(mascara(c.celular)) + '</p>' +
        '<p>' + c.sellos + ' de ' + c.total_sellos + ' sellos · ' + f(c.avance) + ' hacia el siguiente sello</p>' +
        '<p>' + (c.premio_id ? 'Premio disponible' : 'Sin premio disponible') + '</p></div>';
      if(!c.no_mensajes) botonWhatsApp(ficha.firstElementChild,c,"Hola "+c.nombre.split(" ")[0]+", aquí tienes tu tarjeta de Crisanta.",false,"Reenviar enlace");
      return;
    }
    const aviso=$("adminAviso");
    ficha.innerHTML='<div class="box"><h3>'+esc(c.nombre)+'</h3><p>'+esc(c.celular)+' · '+c.sellos+' de '+c.total_sellos+' sellos · '+f(c.avance)+' de avance</p>'+
      '<p>Compras: '+f(c.total_comprado)+' · Premios entregados: '+c.premios_entregados+' · Mensajes: '+c.mensajes+'</p>'+
      '<label><input id="adminSilencio" type="checkbox"> No enviarle mensajes</label><div id="adminEnlace"></div>'+
      '<details><summary>Cambiar celular</summary><label>Nuevo celular <input id="nuevoCel" inputmode="tel" maxlength="10"></label>'+
      '<label>Cómo verificaste la identidad <select id="verifico"><option value="">Elegir</option><option>Mostró su tarjeta abierta en el celular</option><option>Lo conozco personalmente</option><option>Dio nombre completo y número anterior</option></select></label><button id="cambiarCel">Guardar nuevo celular</button></details>'+
      '<details><summary>Unir otra ficha a esta</summary><label>Buscar ficha de origen <input id="buscaOrigen"></label><div id="origenes"></div></details>'+
      '<details><summary>Últimas compras</summary>'+c.compras.map(v=>'<p>'+esc(fd(v.creado_en))+' · '+f(v.total)+(v.anulada?' · Anulada':'')+'</p>').join("")+'</details>'+
      '<details><summary>Registro de cambios</summary>'+c.cambios.map(m=>'<p>'+esc(fd(m.creado_en))+' · '+esc(m.accion.replaceAll("_"," "))+'<br><small>'+esc(Object.entries(m.detalle||{}).map(([k,v])=>k+": "+v).join(" · "))+'</small></p>').join("")+'</details></div>';
    const sil=$("adminSilencio");sil.checked=c.no_mensajes;
    accion(sil,async()=>{try{await rpc("set_no_mensajes",{p_cliente:id,p_valor:sil.checked});await verFicha(id);}catch(e){sil.checked=c.no_mensajes;throw e;}},aviso);
    if(!c.no_mensajes) botonWhatsApp($("adminEnlace"),c,"Hola "+c.nombre.split(" ")[0]+", aquí tienes tu tarjeta de Crisanta.",false,"Reenviar enlace");
    accion($("cambiarCel"),async()=>{
      const tel=$("nuevoCel").value.trim(),ver=$("verifico").value;
      if(!/^3\d{9}$/.test(tel)||!ver) throw new Error("Verifica el número y la identidad.");
      if(!confirm("¿Cambiar el celular a "+tel+" e invalidar el enlace anterior?")) return;
      const nuevo=await rpc("cambiar_celular",{p_cliente:id,p_celular:tel,p_verificacion:ver});
      await verFicha(id);
      if(!nuevo.no_mensajes) {const area=$("adminEnlace");area.replaceChildren();botonWhatsApp(area,nuevo,"Actualizamos tu celular en Crisanta. Este es tu nuevo enlace.",true);}
    },aviso);
    buscar($("buscaOrigen"),$("origenes"),async origen=>{
      if(origen.id===id) throw new Error("Elige otra ficha como origen.");
      if(!confirm("¿Unir "+origen.nombre+" ("+mascara(origen.celular)+") a "+c.nombre+" ("+mascara(c.celular)+")? La ficha de origen se desactivará.")) return;
      await rpc("unir_clientes",{p_origen:origen.id,p_destino:id});await verFicha(id);
    },aviso);
  }
  function elegirCorreccion(zona) {
    zona.innerHTML='<label>Buscar ficha por celular o nombre <input type="search"></label><div class="opciones"></div><button type="button" class="sin-ficha">Dejar sin ficha</button><span role="status"></span>';
    const elegir=c=>{zona.dataset.elegido=c?.id||"";zona.textContent=c?"Asignar a "+c.nombre+" · "+mascara(c.celular):"Guardar sin ficha registrada";};
    buscar(zona.querySelector("input"),zona.querySelector(".opciones"),elegir,zona.querySelector("span"));
    zona.querySelector(".sin-ficha").onclick=()=>elegir(null);
  }
  return { get activa(){return activa;},get seleccion(){return seleccion;},get premio(){return premio;},
    async iniciar(){const revision=sesion;try{const ok=await rpc("sellos_habilitados",{});if(revision===sesion){activa=ok===true;limpiar();}}catch{/* Caja clásica durante instalación o pausa. */}},
    cerrarSesion(){ocultarWhatsApp();sesion++;vistaAdmin++;activa=false;limpiar();ficha.replaceChildren();$("adminResultados").replaceChildren();$("adminBuscar").value="";$("adminAviso").textContent="";$("resumenTarjeta").replaceChildren();},
    ocultarWhatsApp,cobrar,despuesDeVenta,abrirClientes,elegirCorreccion };
}
