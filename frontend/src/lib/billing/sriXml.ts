export interface SriEmisorData {
  ruc: string;
  razonSocial: string;
  nombreComercial?: string | null;
  direccionMatriz: string;
  obligadoContabilidad: boolean;
  regimenTributario?: "GENERAL" | "RIMPE_EMPRENDEDOR" | "RIMPE_NEGOCIO_POPULAR";
  establecimiento: string;
  puntoEmision: string;
  secuencial: string; // 9 dígitos
  ambiente: "testing" | "production";
}

export interface SriReceptorData {
  tipoIdentificacion: "ruc" | "cedula" | "pasaporte" | "consumidor_final";
  identificacion: string;
  razonSocial: string;
  direccion?: string;
  correo?: string;
}

export interface SriDetalleItem {
  codigo: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  descuento?: number;
}

export interface SriFacturaInput {
  emisor: SriEmisorData;
  receptor: SriReceptorData;
  detalles: SriDetalleItem[];
  formaPagoCodigo?: string; // "20" = Otros con utilización del sistema financiero (transferencia)
  fechaEmision?: Date;
}

function escaparXml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/\r?\n/g, " ")
    .trim();
}

function obtenerFechaEcuador(fecha: Date): {
  ddmmyyyy: string;
  ddSlashMmSlashYyyy: string;
} {
  const partes = new Intl.DateTimeFormat("es-EC", {
    timeZone: "America/Guayaquil",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(fecha);

  const dd = partes.find((p) => p.type === "day")?.value || "01";
  const mm = partes.find((p) => p.type === "month")?.value || "01";
  const yyyy = partes.find((p) => p.type === "year")?.value || "2026";

  return {
    ddmmyyyy: `${dd}${mm}${yyyy}`,
    ddSlashMmSlashYyyy: `${dd}/${mm}/${yyyy}`,
  };
}

function calcularDigitoVerificadorModulo11(clave48: string): number {
  let factor = 2;
  let suma = 0;

  for (let i = clave48.length - 1; i >= 0; i--) {
    suma += Number(clave48[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }

  const modulo = 11 - (suma % 11);
  if (modulo === 11) return 0;
  if (modulo === 10) return 1;
  return modulo;
}

export function generarClaveAccesoSRI(params: {
  fecha: Date;
  tipoComprobante?: string; // "01" = Factura
  ruc: string;
  ambiente: "testing" | "production";
  establecimiento: string;
  puntoEmision: string;
  secuencial: string;
}): string {
  const { ddmmyyyy } = obtenerFechaEcuador(params.fecha);
  const tipoComp = params.tipoComprobante || "01";
  const ruc = params.ruc.padStart(13, "0").slice(0, 13);
  const ambienteCod = params.ambiente === "production" ? "2" : "1";
  const serie = `${params.establecimiento.padStart(3, "0")}${params.puntoEmision.padStart(3, "0")}`;
  const secuencial = params.secuencial.padStart(9, "0").slice(0, 9);
  const codigoNumerico = String(
    Math.floor(10000000 + Math.random() * 90000000),
  );
  const tipoEmision = "1"; // Normal

  const clave48 = `${ddmmyyyy}${tipoComp}${ruc}${ambienteCod}${serie}${secuencial}${codigoNumerico}${tipoEmision}`;
  const digito = calcularDigitoVerificadorModulo11(clave48);
  return `${clave48}${digito}`;
}

function mapearTipoIdentificacionSRI(
  tipo: SriReceptorData["tipoIdentificacion"],
  identificacion: string,
): { codigo: string; identificacionNormalizada: string } {
  const idLimpia = identificacion.trim();
  if (tipo === "consumidor_final" || idLimpia === "9999999999999") {
    return { codigo: "07", identificacionNormalizada: "9999999999999" };
  }
  if (tipo === "ruc" || /^\d{13}$/.test(idLimpia)) {
    return { codigo: "04", identificacionNormalizada: idLimpia };
  }
  if (tipo === "cedula" || /^\d{10}$/.test(idLimpia)) {
    return { codigo: "05", identificacionNormalizada: idLimpia };
  }
  return { codigo: "06", identificacionNormalizada: idLimpia };
}

export function construirFacturaXmlV210(input: SriFacturaInput): {
  xml: string;
  claveAcceso: string;
  secuencialCompleto: string;
} {
  const fecha = input.fechaEmision || new Date();
  const { ddSlashMmSlashYyyy } = obtenerFechaEcuador(fecha);
  const ambienteCod = input.emisor.ambiente === "production" ? "2" : "1";
  const estab = input.emisor.establecimiento.padStart(3, "0");
  const ptoEmi = input.emisor.puntoEmision.padStart(3, "0");
  const secuencial = input.emisor.secuencial.padStart(9, "0");

  const claveAcceso = generarClaveAccesoSRI({
    fecha,
    tipoComprobante: "01",
    ruc: input.emisor.ruc,
    ambiente: input.emisor.ambiente,
    establecimiento: estab,
    puntoEmision: ptoEmi,
    secuencial,
  });

  const receptorSri = mapearTipoIdentificacionSRI(
    input.receptor.tipoIdentificacion,
    input.receptor.identificacion,
  );

  let totalSinImpuestos = 0;
  let totalDescuento = 0;

  const detallesXml = input.detalles
    .map((item) => {
      const cantidad = Number(item.cantidad) || 1;
      const precioUnitario = Number(item.precioUnitario) || 0;
      const descuento = Number(item.descuento) || 0;
      const precioTotalSinImpuesto = Number(
        (cantidad * precioUnitario - descuento).toFixed(2),
      );

      totalSinImpuestos += precioTotalSinImpuesto;
      totalDescuento += descuento;

      return `    <detalle>
      <codigoPrincipal>${escaparXml(item.codigo)}</codigoPrincipal>
      <descripcion>${escaparXml(item.descripcion)}</descripcion>
      <cantidad>${cantidad.toFixed(2)}</cantidad>
      <precioUnitario>${precioUnitario.toFixed(2)}</precioUnitario>
      <descuento>${descuento.toFixed(2)}</descuento>
      <precioTotalSinImpuesto>${precioTotalSinImpuesto.toFixed(2)}</precioTotalSinImpuesto>
      <impuestos>
        <impuesto>
          <codigo>2</codigo>
          <codigoPorcentaje>0</codigoPorcentaje>
          <tarifa>0.00</tarifa>
          <baseImponible>${precioTotalSinImpuesto.toFixed(2)}</baseImponible>
          <valor>0.00</valor>
        </impuesto>
      </impuestos>
    </detalle>`;
    })
    .join("\n");

  const totalSinImpuestosStr = totalSinImpuestos.toFixed(2);
  const totalDescuentoStr = totalDescuento.toFixed(2);
  const importeTotalStr = totalSinImpuestos.toFixed(2);
  const formaPago = input.formaPagoCodigo || "20";

  const leyendaRimpe =
    input.emisor.regimenTributario === "RIMPE_EMPRENDEDOR"
      ? "\n    <contribuyenteRimpe>CONTRIBUYENTE RÉGIMEN RIMPE</contribuyenteRimpe>"
      : input.emisor.regimenTributario === "RIMPE_NEGOCIO_POPULAR"
        ? "\n    <contribuyenteRimpe>CONTRIBUYENTE NEGOCIO POPULAR - RÉGIMEN RIMPE</contribuyenteRimpe>"
        : "";

  const nombreComercialTag = input.emisor.nombreComercial
    ? `\n    <nombreComercial>${escaparXml(input.emisor.nombreComercial)}</nombreComercial>`
    : "";

  const camposAdicionales: string[] = [];
  if (input.receptor.correo) {
    camposAdicionales.push(
      `    <campoAdicional nombre="Email">${escaparXml(input.receptor.correo)}</campoAdicional>`,
    );
  }
  if (input.receptor.direccion) {
    camposAdicionales.push(
      `    <campoAdicional nombre="Direccion">${escaparXml(input.receptor.direccion)}</campoAdicional>`,
    );
  }

  const infoAdicionalXml =
    camposAdicionales.length > 0
      ? `\n  <infoAdicional>\n${camposAdicionales.join("\n")}\n  </infoAdicional>`
      : "";

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<factura id="comprobante" version="2.1.0">
  <infoTributaria>
    <ambiente>${ambienteCod}</ambiente>
    <tipoEmision>1</tipoEmision>
    <razonSocial>${escaparXml(input.emisor.razonSocial)}</razonSocial>${nombreComercialTag}
    <ruc>${escaparXml(input.emisor.ruc)}</ruc>
    <claveAcceso>${claveAcceso}</claveAcceso>
    <codDoc>01</codDoc>
    <estab>${estab}</estab>
    <ptoEmi>${ptoEmi}</ptoEmi>
    <secuencial>${secuencial}</secuencial>
    <dirMatriz>${escaparXml(input.emisor.direccionMatriz)}</dirMatriz>${leyendaRimpe}
  </infoTributaria>
  <infoFactura>
    <fechaEmision>${ddSlashMmSlashYyyy}</fechaEmision>
    <dirEstablecimiento>${escaparXml(input.emisor.direccionMatriz)}</dirEstablecimiento>
    <obligadoContabilidad>${input.emisor.obligadoContabilidad ? "SI" : "NO"}</obligadoContabilidad>
    <tipoIdentificacionComprador>${receptorSri.codigo}</tipoIdentificacionComprador>
    <razonSocialComprador>${escaparXml(input.receptor.razonSocial)}</razonSocialComprador>
    <identificacionComprador>${escaparXml(receptorSri.identificacionNormalizada)}</identificacionComprador>
    <totalSinImpuestos>${totalSinImpuestosStr}</totalSinImpuestos>
    <totalDescuento>${totalDescuentoStr}</totalDescuento>
    <totalConImpuestos>
      <totalImpuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>0</codigoPorcentaje>
        <baseImponible>${totalSinImpuestosStr}</baseImponible>
        <valor>0.00</valor>
      </totalImpuesto>
    </totalConImpuestos>
    <propina>0.00</propina>
    <importeTotal>${importeTotalStr}</importeTotal>
    <moneda>DOLAR</moneda>
    <pagos>
      <pago>
        <formaPago>${formaPago}</formaPago>
        <total>${importeTotalStr}</total>
      </pago>
    </pagos>
  </infoFactura>
  <detalles>
${detallesXml}
  </detalles>${infoAdicionalXml}
</factura>`;

  return {
    xml,
    claveAcceso,
    secuencialCompleto: `${estab}-${ptoEmi}-${secuencial}`,
  };
}
