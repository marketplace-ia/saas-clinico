import crypto from "crypto";
import forge from "node-forge";

const ALGORITHM = "aes-256-gcm";

function getEncryptionKey(): Buffer {
  const hexKey = process.env.SRI_ENCRYPTION_KEY?.trim();
  if (!hexKey || !/^[0-9a-fA-F]{64}$/.test(hexKey)) {
    throw new Error(
      "Configuración del servidor incompleta: falta SRI_ENCRYPTION_KEY (64 caracteres hexadecimales).",
    );
  }
  return Buffer.from(hexKey, "hex");
}

export function encryptSecret(plainText: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainText, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecret(payload: string): string {
  const key = getEncryptionKey();
  const [ivHex, authTagHex, encryptedHex] = payload.split(":");
  if (!ivHex || !authTagHex || !encryptedHex) {
    throw new Error("Formato de contraseña cifrada inválido.");
  }
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const encrypted = Buffer.from(encryptedHex, "hex");
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export interface P12ValidationResult {
  fechaCaducidad: string; // YYYY-MM-DD
  titularCn: string;
  emisorCn: string;
}

export function validateP12Certificate(
  p12Buffer: Buffer,
  password: string,
): P12ValidationResult {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    const der = forge.util.createBuffer(p12Buffer.toString("binary"), "raw");
    const asn1 = forge.asn1.fromDer(der);
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, password);
  } catch {
    throw new Error(
      "No se pudo abrir la firma electrónica (.p12/.pfx). Verifica que la contraseña sea correcta y que el archivo no esté dañado.",
    );
  }

  const shroudedKeys =
    p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[
      forge.pki.oids.pkcs8ShroudedKeyBag
    ] || [];
  const plainKeys =
    p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ||
    [];

  if (shroudedKeys.length === 0 && plainKeys.length === 0) {
    throw new Error(
      "El archivo .p12 no contiene una clave privada válida para firmar comprobantes del SRI.",
    );
  }

  const certBags =
    p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ||
    [];
  const certs = certBags
    .map((bag) => bag.cert)
    .filter((cert): cert is forge.pki.Certificate => Boolean(cert));

  if (certs.length === 0) {
    throw new Error("El archivo .p12 no contiene ningún certificado X.509.");
  }

  const certFirma =
    certs.find((cert) => {
      const bc = cert.getExtension("basicConstraints") as {
        cA?: boolean;
      } | null;
      const ku = cert.getExtension("keyUsage") as {
        digitalSignature?: boolean;
        nonRepudiation?: boolean;
      } | null;
      return !bc?.cA && Boolean(ku?.digitalSignature || ku?.nonRepudiation);
    }) ||
    certs.find((cert) => {
      const bc = cert.getExtension("basicConstraints") as {
        cA?: boolean;
      } | null;
      return !bc?.cA;
    }) ||
    certs[0];

  const notAfter = certFirma.validity.notAfter;
  if (!notAfter || notAfter.getTime() <= Date.now()) {
    const fechaTxt = notAfter ? notAfter.toISOString().slice(0, 10) : "vencida";
    throw new Error(
      `Tu firma electrónica caducó el ${fechaTxt}. Debes cargar un certificado vigente.`,
    );
  }

  const getAttr = (
    attrs: forge.pki.CertificateField[],
    shortName: string,
  ): string => {
    const found = attrs.find((a) => a.shortName === shortName);
    return typeof found?.value === "string" ? found.value : "";
  };

  return {
    fechaCaducidad: notAfter.toISOString().slice(0, 10),
    titularCn: getAttr(certFirma.subject.attributes, "CN") || "Titular SRI",
    emisorCn:
      getAttr(certFirma.issuer.attributes, "CN") || "Entidad Certificadora",
  };
}
