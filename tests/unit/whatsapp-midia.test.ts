import { describe, expect, it } from "vitest";
import { mediaTypeForMime, sanitizeFilename } from "@/lib/domain/audio/meta-media";

describe("arquivos no WhatsApp (D48)", () => {
  it("escolhe o tipo de envio pelo formato do arquivo", () => {
    expect(mediaTypeForMime("image/jpeg")).toBe("image");
    expect(mediaTypeForMime("image/png")).toBe("image");
    expect(mediaTypeForMime("application/pdf")).toBe("document");
    expect(mediaTypeForMime("audio/ogg; codecs=opus")).toBe("audio");
    expect(mediaTypeForMime("audio/mpeg")).toBe("audio");
    expect(mediaTypeForMime("video/mp4")).toBe("video");
    expect(mediaTypeForMime("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe("document");
    expect(mediaTypeForMime("image/webp")).toBeNull(); // a Meta não aceita como foto
    expect(mediaTypeForMime("text/html")).toBeNull();
  });

  it("nome de arquivo seguro", () => {
    expect(sanitizeFilename("../../Comprovante PIX ção.pdf")).toBe("Comprovante_PIX_cao.pdf");
    expect(sanitizeFilename("")).toBe("arquivo");
  });
});
