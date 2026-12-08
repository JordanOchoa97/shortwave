# Owner submission checklist

Use the [product specification](product.md#scope-and-submission) and verify the original challenge instructions before sending anything. GitHub reports that the [Shortwave repository](https://github.com/JordanOchoa97/shortwave) is private. Keep it private for submission.

## Release gates

1. Review the [P4 verification evidence](p4-verification.md) and the proposed files. Commit the reviewed changes as one focused P4 commit.
2. Push the P4 branch, open a pull request, and obtain independent review. Verify the hosted integration and Gitleaks jobs on the actual candidate revision.
3. Merge with a commit that preserves the incremental history, then inspect the post-merge workflow conclusion. Confirm the README setup still works at the merged revision.
4. Confirm the final workload statement in the README and work log. Supply any reliable human or AI timing that was unmeasured. Confirm the challenge email receipt and deadline in the applicable timezone. [Work log](../AI_NOTES.md#work-log)

## Submission gates

1. Review and export sanitized AI session evidence as required. Check it for private URLs, authentication material, host paths, and unrelated data. [AI export checklist](../AI_NOTES.md#owner-checklist-for-ai-evidence)
2. Record and review the 1–3 minute demo. [Recording sequence and privacy checklist](demo.md)
3. Invite GitHub reviewer `lougeo` to the private repository. Verify the invitation or accepted access and check the original instructions for any role requirement.
4. Confirm the intended submission channel, video hosting or attachment format, and whether the evaluator requires raw or sanitized session exports. These details require the original challenge instructions.
5. Submit the private repository link and demo through the confirmed channel, include any required timing or AI evidence, and verify receipt. Record the actual submission time after sending.
