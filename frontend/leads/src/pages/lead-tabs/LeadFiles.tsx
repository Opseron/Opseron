import React from "react";
import { useParams } from "react-router-dom";
import { useLeadFiles, useUploadLeadFile, useDeleteLeadFile } from "../../hooks";
import { FileAttachments } from "../../components/FileAttachments";

export default function LeadFiles() {
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: filesRaw = [], isLoading } = useLeadFiles(idSafe);
  const uploadFile = useUploadLeadFile(idSafe);
  const deleteFile = useDeleteLeadFile(idSafe);

  const files = Array.isArray(filesRaw) ? filesRaw : [];

  function handleUpload(file: File) {
    uploadFile.mutate(file);
  }

  return (
    <div className="op-section">
      <h3 className="op-section__title">File Attachments</h3>
      <FileAttachments
        files={files}
        isLoading={isLoading}
        onUpload={handleUpload}
        onDelete={(fileId) => deleteFile.mutate(fileId)}
        isUploading={uploadFile.isPending}
      />
    </div>
  );
}
