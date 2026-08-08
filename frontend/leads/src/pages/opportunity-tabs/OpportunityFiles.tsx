import React from "react";
import { useParams } from "react-router-dom";
import { useOpportunityFiles, useUploadOpportunityFile, useDeleteOpportunityFile } from "../../hooks";
import { FileAttachments } from "../../components/FileAttachments";

export default function OpportunityFiles() {
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: filesRaw = [], isLoading } = useOpportunityFiles(idSafe);
  const uploadFile = useUploadOpportunityFile(idSafe);
  const deleteFile = useDeleteOpportunityFile(idSafe);

  const files = Array.isArray(filesRaw) ? filesRaw : [];

  function handleUpload(file: File) {
    uploadFile.mutate(file);
  }

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">File Attachments</span>
      </div>
      <div className="op-section-card__body">
        <FileAttachments
          files={files}
          isLoading={isLoading}
          onUpload={handleUpload}
          onDelete={(fileId) => deleteFile.mutate(fileId)}
          isUploading={uploadFile.isPending}
        />
      </div>
    </div>
  );
}
